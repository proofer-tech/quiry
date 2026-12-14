"use server";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { cleanFormDefaults, cleanSendSettings } from "@/lib/app-settings";
import { emitSettingsUpdated, saveSender } from "@/lib/send-data";
import { applyTerm, type TermPatch } from "@/lib/term-settings";
import { enableNeeds, servicesOn } from "@/lib/services-on";
import { createSender, updateSender, deleteSender, listSenders, SenderError } from "@/lib/send-senders";

type R = { ok: boolean };
async function ctxOf(ws: string, perm: string, path: string) {
  try { return await settingsCtx(ws, perm, path); } catch { return null; }
}
async function event(account: string, wsId: string, keys: string[]) {
  await emitSettingsUpdated(wsId, account, keys);
}

// 폼 설정: 새 설문 기본값. workspaces.settings.form_defaults 에 합쳐 쓴다
// ponytail: 읽고 쓰는 사이에 다른 설정 저장이 끼면 그 값이 되돌아간다. 설정 저장이 드물어 잠그지 않는다
export async function saveFormDefaults(ws: string, input: unknown): Promise<R> {
  const ctx = await ctxOf(ws, "workspace.settings", "settings/app/form/defaults");
  if (!ctx) return { ok: false };
  const cur = must(await db().from("workspaces").select("settings").eq("id", ctx.workspace.id).single()) as { settings: Record<string, unknown> | null };
  const settings = { ...(cur.settings ?? {}), form_defaults: cleanFormDefaults(input) };
  must(await db().from("workspaces").update({ settings }).eq("id", ctx.workspace.id).select("id"));
  await event(ctx.account.id, ctx.workspace.id, ["form_defaults"]);
  revalidatePath(`/console/${ws}/settings/app/form/defaults`);
  return { ok: true };
}

// 센드 설정: 보내는 사람과 수신 거부. 작성 화면의 보내는 사람 창과 같은 send_sender 를 쓴다(들어온 키만 바뀐다)
export async function saveSendSettings(ws: string, input: Record<string, unknown>): Promise<R> {
  const ctx = await ctxOf(ws, "send.write", "settings/app/send/sender");
  if (!ctx) return { ok: false };
  await saveSender(ctx.workspace.id, cleanSendSettings(input));
  await event(ctx.account.id, ctx.workspace.id, ["send_sender"]);
  revalidatePath(`/console/${ws}/settings/app/send`, "layout");
  return { ok: true };
}

// 보내는 사람(SendSenders): send_senders 에 이름, 주소, 사이트를 저장하고, 회사 정보, 답장 주소, 수신 거부 문구는 옛 send_sender 에 합쳐 쓴다(보내는 사람별 칸이 없다)
// 첫 보내는 사람의 이름은 옛 from_name 에도 써서 아직 옛 값을 읽는 발송 경로가 같은 이름을 쓴다.
export async function saveSenderCard(ws: string, input: Record<string, unknown>): Promise<{ ok: boolean; code?: string }> {
  const ctx = await ctxOf(ws, "send.write", "settings/app/send/sender");
  if (!ctx) return { ok: false };
  const id = typeof input.id === "string" && input.id !== "legacy" ? input.id : null;
  const body = { name: String(input.name ?? ""), local_part: String(input.local_part ?? ""), domain_id: String(input.domain_id ?? ""), sites: Array.isArray(input.sites) ? input.sites.map(String) : [] };
  try {
    const s = id ? await updateSender(ctx.workspace.id, id, body) : await createSender(ctx.workspace.id, body);
    const first = (await listSenders(ctx.workspace.id))[0];
    await saveSender(ctx.workspace.id, { company: String(input.company ?? ""), address: String(input.address ?? ""), contact: String(input.contact ?? ""), reply_to: String(input.reply_to ?? ""), unsub_text: String(input.unsub_text ?? ""), ...(first?.id === s.id ? { from_name: s.name } : {}) });
  } catch (e) {
    if (e instanceof SenderError) return { ok: false, code: e.code };
    throw e;
  }
  await event(ctx.account.id, ctx.workspace.id, ["send_sender"]);
  revalidatePath(`/console/${ws}/settings/app/send`, "layout");
  return { ok: true };
}

export async function deleteSenderCard(ws: string, id: string): Promise<R> {
  const ctx = await ctxOf(ws, "send.write", "settings/app/send/sender");
  if (!ctx) return { ok: false };
  await deleteSender(ctx.workspace.id, id);
  revalidatePath(`/console/${ws}/settings/app/send`, "layout");
  return { ok: true };
}

// 약관과 동의 설정(TermNotice): quiry 표시, 자동 통지, 재확인. Free/Partner 범위는 여기서 서버가 막는다(D33).
// 자동 통지나 재확인을 켤 때 발송이 꺼져 있으면 needs_send 로 돌려보내고, 화면이 묻고 withSend 로 다시 부르면 발송도 함께 켠다(D3).
export async function saveTermSettings(ws: string, patch: TermPatch, withSend = false): Promise<{ ok: boolean; code?: "partner_only" | "needs_send" }> {
  const ctx = await ctxOf(ws, "workspace.settings", "settings/app/term/notice");
  if (!ctx) return { ok: false };
  const p: TermPatch = { showQuiry: typeof patch.showQuiry === "boolean" ? patch.showQuiry : undefined, autoNotice: typeof patch.autoNotice === "boolean" ? patch.autoNotice : undefined, reconfirm: typeof patch.reconfirm === "boolean" ? patch.reconfirm : undefined };
  const row = must(await db().from("workspaces").select("plan,settings").eq("id", ctx.workspace.id).single()) as { plan: string; settings: Record<string, unknown> | null };
  const r = applyTerm(row.settings, row.plan, p, ctx.account.id, new Date());
  if (!r.ok) return { ok: false, code: r.code };
  let settings: Record<string, unknown> = { ...(row.settings ?? {}), term: r.term };
  if (p.autoNotice || p.reconfirm) {
    const needs = enableNeeds("term.auto_notice", servicesOn(settings));
    if (needs.length && !withSend) return { ok: false, code: "needs_send" };
    if (needs.length) settings = { ...settings, services: { ...servicesOn(settings), ...Object.fromEntries(needs.map((n) => [n, true])) } };
  }
  // ponytail: 읽고 쓰는 사이에 다른 설정 저장이 끼면 되돌아간다(saveFormDefaults 와 같다)
  must(await db().from("workspaces").update({ settings }).eq("id", ctx.workspace.id).select("id"));
  await event(ctx.account.id, ctx.workspace.id, ["term"]);
  revalidatePath(`/console/${ws}/settings`, "layout");
  return { ok: true };
}
