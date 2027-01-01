"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { waitUntil } from "@vercel/functions";
import { hasFeature } from "@/lib/plan-table";
import { assertCan, currentUser, requireAccount, type ConsoleCtx } from "@/lib/console-auth";
import { rpc } from "@/lib/db";
import { esc, sendMail } from "@/lib/mail";
import {
  cancelSend, cleanAudience, confirmSend, createSend, deleteSend, dispatchSend, resolveAudience, getSend, isFirstAd, loadSendWs, monthLimit, monthUsed, planSend, recipientMail, saveSender, emitSettingsUpdated, sendTest, updateSend,
  SendError, sendStatus, type Audience, type RecipientMail, type SendActor,
} from "@/lib/send-data";
import type { Sender } from "@/lib/send-blocks";
import { cleanCond, cleanIds, condOptions, finalIds, pickAllIds, pickPage, PICK_MAX, type CondOptions, type PickPage } from "@/lib/send-audience";
import { bumpTemplateUse, createTemplate, deleteTemplate, listTemplates, updateTemplate } from "@/lib/send-templates";
import { smsGate, smsKindOf } from "@/lib/sms-gate";
import { featureAvailable, servicesOn } from "@/lib/services-on";
import { fieldValuesOf, listFieldDefs } from "@/lib/lead";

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
  if (!ctx) redirect(`/console/${ws}`);
  const s = await createSend(ctx.workspace.id, actorOf(ctx));
  redirect(`/console/${ctx.workspace.slug}/s/${s.id}`);
}
export async function duplicateSendAction(ws: string, id: string): Promise<void> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) redirect(`/console/${ws}`);
  // 가져온 발송은 복사할 본문이 없다. 목록으로 돌려보낸다
  const s = await createSend(ctx.workspace.id, actorOf(ctx), { from: id }).catch((e) => { if (e instanceof SendError && e.code === "imported") return null; throw e; });
  redirect(`/console/${ctx.workspace.slug}${s ? `/s/${s.id}` : ""}`);
}
export async function deleteSendAction(ws: string, id: string): Promise<void> {
  const ctx = await guard(ws, "send.write");
  if (ctx) { try { await deleteSend(ctx.workspace.id, id); } catch { /* 이미 지웠거나 임시 저장이 아니다 */ } }
  revalidatePath(`/send/${ws}`);
  redirect(`/console/${ws}`);
}

export type SaveResult = { ok: true; at: string } | { ok: false; code: string };
export async function saveDraftAction(ws: string, id: string, patch: { subject?: string; preheader?: string; purpose?: string | null; widget_id?: string | null; blocks?: unknown; audience?: unknown }): Promise<SaveResult> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) return { ok: false, code: "auth" };
  // 약관과 동의가 꺼져 있으면 광고는 고를 수 없다(서버에서도 거절)
  if (patch.purpose === "ad" && !featureAvailable("send.ad", servicesOn(ctx.workspace.settings))) return { ok: false, code: "ad_locked" };
  try { const s = await updateSend(ctx.workspace.id, id, patch); return { ok: true, at: s.updated_at }; } catch (e) { return { ok: false, code: codeOf(e) }; }
}

export type AudiencePreview = {
  ok: true; total: number; matched: number; off: number; bounced: number; sample: { email: string; name: string | null }[];
  marketing: number; night: number; consent: number; // 동의가 없어서 빠진 사람 수
  vars: number; // 치환자 값도 기본값도 없어서 빠진 사람 수
  isNight: boolean; nightMissing: number; deferTo: string | null; // 야간 광고: 야간 동의가 없는 사람 수와 미루면 보낼 시각
  consentAsk: boolean; promo: string | null; noMarketing: number; // 일반 메일: 본문의 동의 요청, 홍보로 보이는 낱말, 광고 동의가 없는 사람 수
  firstAd: boolean; plan: string; used: number; limit: number | null; // 첫 광고 확인, 요금제와 이번 달 보낸 수와 한도
} | { ok: false; code: string };
// id 가 있으면 저장된 메일의 종류와 본문으로 동의 걸러내기까지 계산한다. at 은 예약 시각(없으면 지금), night 은 야간 광고 처리
export async function previewAudienceAction(ws: string, audience: Audience, id?: string, at?: string | null, night?: "defer" | "drop"): Promise<AudiencePreview> {
  const ctx = await guard(ws, "send.read");
  if (!ctx) return { ok: false, code: "auth" };
  try {
    const wsId = ctx.workspace.id;
    const s = id ? await getSend(wsId, id) : null;
    const when = at ? new Date(at) : null;
    const p = await planSend(wsId, { purpose: s?.purpose ?? "general", subject: s?.subject ?? "", preheader: s?.preheader ?? "", blocks: s?.blocks ?? [], audience: cleanAudience(audience), widget_id: s?.widget_id }, { at: when && !Number.isNaN(when.getTime()) ? when : null, night }, ctx);
    const sws = await loadSendWs(wsId), plan = sws.plan;
    const used = await monthUsed(wsId, p.at ?? new Date());
    return {
      ok: true, total: p.items.length, matched: p.matched, off: p.off, bounced: p.bounced, sample: p.items.slice(0, 5).map((i) => ({ email: i.email, name: i.name })),
      marketing: p.ex.marketing, night: p.ex.night, consent: p.ex.consent, vars: p.ex.vars, isNight: p.night, nightMissing: p.nightMissing, deferTo: p.deferTo?.toISOString() ?? null,
      consentAsk: p.consentAsk, promo: p.promo, noMarketing: p.noMarketing,
      firstAd: s?.purpose === "ad" ? await isFirstAd(wsId) : false, plan, used, limit: await monthLimit(wsId),
    };
  } catch { return { ok: false, code: "fail" }; }
}

// 치환자 미리보기용 받는 사람 목록: 이름, 이메일, 추가 필드 값(필드 이름 기준). 화면은 앞 PEOPLE_CAP 명만 받고 총 인원은 total 로 안다
// ponytail: 파일의 열(열.머리글)은 아직 저장하지 않아 cols 는 비어 있다. 받는 사람 파일에 열을 담는 단계에서 채운다
const PEOPLE_CAP = 500;
export type RecipientVars = { ok: true; total: number; fieldNames: string[]; people: { email: string; name: string | null; fields: Record<string, string> }[] } | { ok: false; code: string };
export async function recipientVarsAction(ws: string, audience: Audience): Promise<RecipientVars> {
  const ctx = await guard(ws, "send.read");
  if (!ctx) return { ok: false, code: "auth" };
  try {
    const r = await resolveAudience(ctx.workspace.id, cleanAudience(audience), ctx);
    const defs = await listFieldDefs(ctx.workspace.id);
    const head = r.items.slice(0, PEOPLE_CAP);
    const vals = await fieldValuesOf(ctx.workspace.id, head.flatMap((i) => (i.contact_id ? [i.contact_id] : [])));
    const people = head.map((i) => {
      const v = (i.contact_id && vals.get(i.contact_id)) || {};
      return { email: i.email, name: i.name, fields: Object.fromEntries(defs.filter((d) => v[d.id]).map((d) => [d.name, v[d.id]])) };
    });
    return { ok: true, total: r.items.length, fieldNames: defs.map((d) => d.name), people };
  } catch { return { ok: false, code: "fail" }; }
}

// 받는 사람 표 한 쪽(10명). 조건, 직접 뺌, 직접 더함은 화면이 들고 있다가 부를 때마다 함께 보낸다. 보기(전체, 받는 사람, 빠진 사람)와 검색어와 쪽
export type PickQuery = { cond: unknown; pick: unknown; view: "all" | "in" | "out"; q: string; page: number };
export async function pickPageAction(ws: string, p: PickQuery): Promise<{ ok: true; data: PickPage } | { ok: false }> {
  const ctx = await guard(ws, "send.read");
  if (!ctx) return { ok: false };
  try {
    const view = p.view === "in" || p.view === "out" ? p.view : "all";
    return { ok: true, data: await pickPage(ctx, { cond: cleanCond(p.cond), pick: cleanIds(p.pick, PICK_MAX) }, { view, q: String(p.q ?? "").slice(0, 100), page: Math.max(0, Math.floor(Number(p.page) || 0)) }) };
  } catch (e) { console.error("send pick", (e as Error).message); return { ok: false }; }
}
// 머리 체크박스: 현재 조건, 탭, 검색어에 든 받을 수 있는 사람 id 전부(쪽과 무관)
export async function pickAllAction(ws: string, p: Omit<PickQuery, "page">): Promise<{ ok: true; ids: string[] } | { ok: false }> {
  const ctx = await guard(ws, "send.read");
  if (!ctx) return { ok: false };
  try {
    const view = p.view === "in" || p.view === "out" ? p.view : "all";
    return { ok: true, ids: await pickAllIds(ctx, { cond: cleanCond(p.cond), pick: cleanIds(p.pick, PICK_MAX) }, { view, q: String(p.q ?? "").slice(0, 100) }) };
  } catch (e) { console.error("send pick all", (e as Error).message); return { ok: false }; }
}
// 옛 audience(조건에서 직접 뺌과 더함)를 다시 열 때 체크한 사람 id 로 바꾼다
export async function legacyPickAction(ws: string, a: { cond: unknown; out: unknown; add: unknown }): Promise<{ ok: true; ids: string[] } | { ok: false }> {
  const ctx = await guard(ws, "send.read");
  if (!ctx) return { ok: false };
  try { return { ok: true, ids: (await finalIds(ctx, { cond: cleanCond(a.cond), out: cleanIds(a.out), add: cleanIds(a.add) })).ids.slice(0, PICK_MAX) }; } catch (e) { console.error("send legacy pick", (e as Error).message); return { ok: false }; }
}
// 조건 추가 팝오버: 고른 조건(draft) 기준의 항목별 값과 값마다 사람 수, 적용하면 몇 명인지
export async function condOptionsAction(ws: string, draft: unknown): Promise<{ ok: true; data: CondOptions } | { ok: false }> {
  const ctx = await guard(ws, "send.read");
  if (!ctx) return { ok: false };
  try { return { ok: true, data: await condOptions(ctx, cleanCond(draft)) }; } catch (e) { console.error("send cond", (e as Error).message); return { ok: false }; }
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
export async function confirmSendAction(ws: string, id: string, at: string | null, opts: { night?: "defer" | "drop"; adAck?: boolean } = {}): Promise<ConfirmResult> {
  const ctx = await guard(ws, "send.deliver");
  if (!ctx) return { ok: false, code: "auth" };
  const when = at ? new Date(at) : null;
  if (when && Number.isNaN(when.getTime())) return { ok: false, code: "past" };
  try {
    const r = await confirmSend(ctx.workspace.id, actorOf(ctx), id, when, undefined, ctx, { night: opts.night === "defer" ? "defer" : "drop", adAck: opts.adAck === true });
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
  // 약관 고지를 거두는 일이라 고지를 거는 것과 같은 권한(term.write)도 있어야 한다
  if ((await getSend(ctx.workspace.id, id))?.group_kind && !ctx.can("term.write")) return { ok: false };
  try { await cancelSend(ctx.workspace.id, actorOf(ctx), id); revalidatePath(`/send/${ctx.workspace.slug}`, "layout"); return { ok: true }; } catch { return { ok: false }; }
}

// 내용 보기: 받는 사람 한 명에게 가는 메일을 그대로 그린다. 쓰거나 보내지 않는다
export async function recipientMailAction(ws: string, id: string, recipientId: string): Promise<RecipientMail | null> {
  const ctx = await guard(ws, "send.read");
  if (!ctx || typeof id !== "string" || typeof recipientId !== "string" || !recipientId) return null;
  try { return await recipientMail(ctx.workspace.id, id, recipientId); } catch (e) { console.error("send recipient mail", (e as Error).message); return null; }
}

export async function saveSenderAction(ws: string, sender: Sender): Promise<{ ok: boolean; sender?: Sender }> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) return { ok: false };
  const s = await saveSender(ctx.workspace.id, sender);
  await emitSettingsUpdated(ctx.workspace.id, ctx.account.id, ["send_sender"]);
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
    revalidatePath(`/lead/${ctx.workspace.slug}/contacts/${contactId}`);
    return { ok: true };
  } catch { return { ok: false }; }
}

// ---- 템플릿(시안 SendTemplates, NewsComposeSaveTemplate) ----
// 저장 입력은 제목과 본문 블록뿐이다. 받는 사람, 보낼 때, 받는 사람 파일은 이 경로로 들어갈 수 없다(D18)
export async function saveTemplateAction(ws: string, input: { mode: "new" | "update"; tplId?: string; name: string; subject: string; blocks: unknown; purpose?: "general" | "ad" | null; site_key?: string | null }): Promise<{ ok: true; id: string; name: string } | { ok: false; code: string }> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) return { ok: false, code: "auth" };
  const body = { channel: "mail" as const, name: input.name, subject: input.subject, blocks: input.blocks, purpose: input.purpose, site_key: input.site_key };
  try {
    const r = input.mode === "update" && input.tplId ? await updateTemplate(ctx.workspace.id, input.tplId, body, ctx.account.id) : await createTemplate(ctx.workspace.id, body, ctx.account.id);
    revalidatePath(`/send/${ws}/templates`);
    return { ok: true, id: r.id, name: r.name };
  } catch (e) { return { ok: false, code: codeOf(e) }; }
}
export async function saveSmsTemplateAction(ws: string, input: { name: string; body: string }): Promise<{ ok: true; id: string } | { ok: false; code: string }> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) return { ok: false, code: "auth" };
  if (!hasFeature(ctx.workspace, "sms")) return { ok: false, code: "plan" }; // Free 는 문자 작성이 잠긴다(이미 만든 템플릿은 그대로 남는다)
  try {
    const r = await createTemplate(ctx.workspace.id, { channel: "sms", name: input.name, body: input.body }, ctx.account.id);
    revalidatePath(`/send/${ws}/templates`);
    return { ok: true, id: r.id };
  } catch (e) { return { ok: false, code: codeOf(e) }; }
}
// 문자 발송(서버 틀). 플랜과 플래그를 통과해도 발송 연동이 없어 지금은 "not_implemented" 로 끝난다.
export async function sendSmsAction(ws: string, input: { body: string }): Promise<{ ok: false; code: "auth" | "plan" | "flag_off" | "not_implemented" }> {
  const ctx = await guard(ws, "send.deliver");
  if (!ctx) return { ok: false, code: "auth" };
  const denied = smsGate(ctx.workspace, smsKindOf(Buffer.byteLength(input.body, "utf8")));
  return { ok: false, code: denied ?? "not_implemented" };
}
export async function deleteTemplateAction(ws: string, id: string): Promise<void> {
  const ctx = await guard(ws, "send.write");
  if (ctx) { try { await deleteTemplate(ctx.workspace.id, id); } catch { /* 이미 지웠거나 시스템 템플릿이다 */ } }
  revalidatePath(`/send/${ws}/templates`);
  redirect(`/console/${ws}/templates`);
}
// 템플릿으로 새 메일 초안을 만들어 작성 화면으로 보낸다. tpl 을 달아 두면 작성 화면에서 "고치기"를 고를 수 있다
export async function useTemplateAction(ws: string, id: string, edit: boolean): Promise<void> {
  const ctx = await guard(ws, "send.write");
  if (!ctx) redirect(`/console/${ws}`);
  const tpl = (await listTemplates(ctx.workspace.id, "mail")).find((x) => x.id === id);
  if (!tpl) redirect(`/console/${ws}/templates`);
  const s = await createSend(ctx.workspace.id, actorOf(ctx), { subject: tpl.subject, blocks: tpl.blocks });
  if (!tpl.system) await bumpTemplateUse(ctx.workspace.id, tpl.id).catch(() => {});
  redirect(`/console/${ctx.workspace.slug}/s/${s.id}${edit && !tpl.system ? `?tpl=${tpl.id}` : ""}`);
}

// 정지 해제 요청: 새 경로 없이 운영 알림 메일(OPS_ALERT_EMAIL, 없으면 OWNER_EMAIL)로 보낸다. 풀지는 운영자가 정한다.
export async function requestReleaseAction(ws: string, note: string): Promise<{ ok: boolean }> {
  const ctx = await guard(ws, "send.read");
  if (!ctx) return { ok: false };
  const st = await sendStatus(ctx.workspace.id);
  if (!st?.blocked) return { ok: false };
  const to = process.env.OPS_ALERT_EMAIL || process.env.OWNER_EMAIL;
  if (!to) return { ok: false };
  const body = `${ctx.workspace.name} (${ctx.workspace.slug})\n${ctx.account.email ?? ""}\n${st.reason ?? ""} complaints=${st.complaints} sent_30d=${st.sent_30d}\n\n${note.slice(0, 2000)}`;
  try { await sendMail({ to, locale: "ko", subject: `[운영] ${ctx.workspace.name}(${ctx.workspace.slug}) 발송 정지 해제 요청`, text: body, html: `<pre style="font-family:inherit;white-space:pre-wrap">${esc(body)}</pre>`, replyTo: ctx.account.email ?? undefined }); } catch { return { ok: false }; }
  return { ok: true };
}
