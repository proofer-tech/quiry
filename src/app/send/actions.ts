"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { waitUntil } from "@vercel/functions";
import { assertCan, currentUser, requireAccount, type ConsoleCtx } from "@/lib/console-auth";
import { rpc } from "@/lib/db";
import {
  cancelSend, cleanAudience, confirmSend, createSend, deleteSend, dispatchSend, resolveAudience, saveSender, sendTest, updateSend,
  SendError, type Audience, type SendActor,
} from "@/lib/send-data";
import type { Sender } from "@/lib/send-blocks";
import { servicesOn } from "@/lib/services-on";

// 센드 쓰기. 로그인, 워크스페이스 멤버, 권한(send.write 작성, send.deliver 보내기와 예약)은 서버가 다시 확인한다.
// 센드를 끈 워크스페이스는 모두 막는다(연동 설정이 켜기를 맡는다).
async function guard(ws: string, key: "send.write" | "send.deliver" | "send.read") {
  if (!(await currentUser())) return null;
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  try { assertCan(ctx, key); } catch { return null; }
  if (ctx.workspace.locked_at || !servicesOn(ctx.workspace.settings).send) return null;
  return ctx;
}
const actorOf = (ctx: ConsoleCtx): SendActor => ({ type: "operator", id: ctx.account.id });
const codeOf = (e: unknown) => (e instanceof SendError ? e.code : "fail");

export async function createSendAction(ws: string): Promise<void> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) redirect(`/${ws}`);
  const s = await createSend(ctx.workspace.id, actorOf(ctx));
  redirect(`/${ctx.workspace.slug}/s/${s.id}`);
}
export async function duplicateSendAction(ws: string, id: string): Promise<void> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) redirect(`/${ws}`);
  const s = await createSend(ctx.workspace.id, actorOf(ctx), { from: id });
  redirect(`/${ctx.workspace.slug}/s/${s.id}`);
}
export async function deleteSendAction(ws: string, id: string): Promise<void> {
  const ctx = await guard(ws, "send.write");
  if (ctx) { try { await deleteSend(ctx.workspace.id, id); } catch { /* 이미 지웠거나 임시 저장이 아니다 */ } }
  revalidatePath(`/send/${ws}`);
  redirect(`/${ws}`);
}

export type SaveResult = { ok: true; at: string } | { ok: false; code: string };
export async function saveDraftAction(ws: string, id: string, patch: { subject?: string; preheader?: string; blocks?: unknown; audience?: unknown }): Promise<SaveResult> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) return { ok: false, code: "auth" };
  try { const s = await updateSend(ctx.workspace.id, id, patch); return { ok: true, at: s.updated_at }; } catch (e) { return { ok: false, code: codeOf(e) }; }
}

export type AudiencePreview = { ok: true; total: number; matched: number; off: number; bounced: number; sample: { email: string; name: string | null }[] } | { ok: false; code: string };
export async function previewAudienceAction(ws: string, audience: Audience): Promise<AudiencePreview> {
  const ctx = await guard(ws, "send.read");
  if (!ctx) return { ok: false, code: "auth" };
  try {
    const r = await resolveAudience(ctx.workspace.id, cleanAudience(audience));
    return { ok: true, total: r.items.length, matched: r.matched, off: r.off, bounced: r.bounced, sample: r.items.slice(0, 5).map((i) => ({ email: i.email, name: i.name })) };
  } catch { return { ok: false, code: "fail" }; }
}

export async function testSendAction(ws: string, id: string, to: string[]): Promise<{ ok: true; sent: number; at: string } | { ok: false; code: string }> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) return { ok: false, code: "auth" };
  try {
    const sent = await sendTest(ctx.workspace.id, id, to.length ? to : [ctx.account.email], ctx.locale);
    return sent ? { ok: true, sent, at: new Date().toISOString() } : { ok: false, code: "address" };
  } catch (e) { console.error("send test", (e as Error).message); return { ok: false, code: codeOf(e) }; }
}

export type ConfirmResult = { ok: true; count: number } | { ok: false; code: string; checks?: string[] };
// at 이 null 이면 지금 보낸다. 받는 사람을 다시 가려 확정하고 보내기 작업을 맡긴다
export async function confirmSendAction(ws: string, id: string, at: string | null): Promise<ConfirmResult> {
  const ctx = await guard(ws, "send.deliver");
  if (!ctx) return { ok: false, code: "auth" };
  const when = at ? new Date(at) : null;
  if (when && Number.isNaN(when.getTime())) return { ok: false, code: "past" };
  try {
    const r = await confirmSend(ctx.workspace.id, actorOf(ctx), id, when);
    if (!when) waitUntil(dispatchSend(id).catch((e) => console.error("send dispatch", (e as Error).message)));
    revalidatePath(`/send/${ctx.workspace.slug}`, "layout");
    return { ok: true, count: r.recipient_count };
  } catch (e) {
    if (e instanceof SendError) return { ok: false, code: e.code, checks: e.checks };
    console.error("send confirm", (e as Error).message);
    return { ok: false, code: "fail" };
  }
}
export async function cancelSendAction(ws: string, id: string): Promise<{ ok: boolean }> {
  const ctx = await guard(ws, "send.deliver");
  if (!ctx) return { ok: false };
  try { await cancelSend(ctx.workspace.id, actorOf(ctx), id); revalidatePath(`/send/${ctx.workspace.slug}`, "layout"); return { ok: true }; } catch { return { ok: false }; }
}

export async function saveSenderAction(ws: string, sender: Sender): Promise<{ ok: boolean; sender?: Sender }> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) return { ok: false };
  const s = await saveSender(ctx.workspace.id, sender);
  revalidatePath(`/send/${ctx.workspace.slug}`, "layout");
  return { ok: true, sender: s };
}

// 고객 상세의 발송 받기 스위치(quiry.me 콘솔). 센드를 켠 워크스페이스에서 contact.edit 권한이 있는 멤버만. 메일과 문자 값 모두 이 함수가 바꾼다
export async function setContactSendPrefAction(ws: string, contactId: string, channel: "mail" | "sms", off: boolean): Promise<{ ok: boolean }> {
  if (!(await currentUser())) return { ok: false };
  const ctx = await requireAccount(ws);
  if (!servicesOn(ctx.workspace.settings).send || !ctx.can("contact.edit")) return { ok: false };
  try {
    await rpc("cmd_send_pref", { p_ws: ctx.workspace.id, p_actor: actorOf(ctx), p_contact: contactId, p_channel: channel === "sms" ? "sms" : "mail", p_off: off, p_via: "console" });
    revalidatePath(`/console/${ctx.workspace.slug}/contacts/${contactId}`);
    return { ok: true };
  } catch { return { ok: false }; }
}
