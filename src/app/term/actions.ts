"use server";
import { revalidatePath } from "next/cache";
import { assertCan, currentUser, requireAccount } from "@/lib/console-auth";
import { cmdConsent, getItem, getDraft, importConsentItems, listItems, replacedBy, termSites } from "@/lib/consent-items";
import { NOTICE_MAX, noticeError, previewNotice, scheduleNotice, type NoticePreview } from "@/lib/term-notify";
import { db, must } from "@/lib/db";
import { noticeReason, reasonArgs } from "@/lib/term-notice-rule";
import { applyNotice, applyTerm, type TermPatch } from "@/lib/term-settings";
import { enableNeeds, servicesOn } from "@/lib/services-on";
import { emitSettingsUpdated } from "@/lib/send-data";

// 약관과 동의 쓰기. 로그인, 멤버, 권한(term.write)은 서버가 다시 확인하고, 저장은 cmd_consent 로만 한다.
// ponytail: 약관 전용 권한 키가 없어 발송 권한을 빌린다. 키가 생기면 여기와 화면의 can 을 함께 바꾼다
async function guard(ws: string) {
  if (!(await currentUser())) return null;
  const ctx = await requireAccount(ws);
  try { assertCan(ctx, "term.write"); } catch { return null; }
  return ctx.workspace.locked_at ? null : ctx;
}

export type TermResult = { ok: true; warn?: "notify" } | { ok: false; error: "forbidden" | "invalid" | "fail" | "too_close" };
export type NoticeResult = { ok: true; warn?: "notify" } | { ok: false; error: "forbidden" | "invalid" | "fail" | "too_close" | "notice_exists" | "too_long" } | { ok: false; error: "superseded"; latest: string };

// 기본 템플릿 4개로 만들기: 없는 것만 만든다
const UID = /^[0-9a-f-]{36}$/i;
// 사이트(widgets.id)가 이 워크스페이스 것인지 서버에서 다시 확인한다
async function siteOf(wsId: string, id: unknown) {
  return typeof id === "string" && UID.test(id) ? (await termSites(wsId)).find((s) => s.id === id) ?? null : null;
}

export async function seedItemsAction(ws: string, siteId: string): Promise<TermResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  if (!(await siteOf(ctx.workspace.id, siteId))) return { ok: false, error: "invalid" };
  try { await cmdConsent(ctx.workspace.id, ctx.account.id, "item_seed", { site_id: siteId }); } catch { return { ok: false, error: "fail" }; }
  revalidatePath(`/console/${ws}`);
  return { ok: true };
}

// 직접 만들기: 이름만으로 항목을 만든다
export async function createItemAction(ws: string, siteId: string, name: string): Promise<TermResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  if (!(await siteOf(ctx.workspace.id, siteId))) return { ok: false, error: "invalid" };
  const n = typeof name === "string" ? name.trim().slice(0, 80) : "";
  if (!n) return { ok: false, error: "invalid" };
  try { await cmdConsent(ctx.workspace.id, ctx.account.id, "item_create", { name: n, site_id: siteId }); } catch { return { ok: false, error: "fail" }; }
  revalidatePath(`/console/${ws}`);
  return { ok: true };
}


// 게시한 판에 고지 붙이기: cmd text_notify 로 예약 시각과 안내문을 저장하고, 같은 함수로 동의자마다 한 통씩 예약한다
export async function noticeTextAction(ws: string, textId: string, o: { unfavorable?: boolean; sendAt?: string; message?: string; reason?: string; reasonText?: string } = {}): Promise<NoticeResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  if (typeof textId !== "string" || !UID.test(textId)) return { ok: false, error: "invalid" };
  const msg = typeof o.message === "string" ? o.message.trim() : "";
  if (msg.length > NOTICE_MAX) return { ok: false, error: "too_long" };
  const why = noticeReason(o.reason, o.reasonText);
  if (why === "invalid") return { ok: false, error: "invalid" };
  if (o.sendAt && o.sendAt !== "now" && Number.isNaN(Date.parse(o.sendAt))) return { ok: false, error: "invalid" };
  const latest = await replacedBy(ctx.workspace.id, textId);
  if (latest) return { ok: false, error: "superseded", latest };
  try { await cmdConsent(ctx.workspace.id, ctx.account.id, "text_notify", { text_id: textId, unfavorable: o.unfavorable === true, ...(o.sendAt ? { send_at: o.sendAt } : {}), ...(msg ? { notice_message: msg } : {}), ...reasonArgs(why) }); }
  catch (e) { return { ok: false, error: noticeError(e) }; }
  revalidatePath(`/console/${ws}`);
  try { await scheduleNotice(ctx.workspace.id, { type: "operator", id: ctx.account.id }, textId); } catch { return { ok: true, warn: "notify" }; }
  return { ok: true };
}

// 고지 미리보기: 쓰거나 보내지 않는다. 제목, 본문, 보내는 사람, 받는 사람 수
export async function previewNoticeAction(ws: string, textId: string, message?: string, effectiveOn?: string, reason?: { code?: string; text?: string }): Promise<{ ok: true; preview: NoticePreview } | { ok: false; error: "forbidden" | "invalid" | "too_long" }> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  if (typeof textId !== "string" || !UID.test(textId)) return { ok: false, error: "invalid" };
  if (typeof message === "string" && message.trim().length > NOTICE_MAX) return { ok: false, error: "too_long" };
  // 직접 쓰기를 고르고 아직 안 쓴 동안은 이유 없이 보여 준다
  const why = reason ? noticeReason(reason.code, reason.text) : undefined;
  const p = await previewNotice(ctx.workspace.id, textId, { ...(why === undefined ? {} : { reason: why === "invalid" ? null : why }), ...(typeof message === "string" ? { message: message.trim() || null } : {}), ...(typeof effectiveOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(effectiveOn) ? { effectiveOn } : {}) });
  return p ? { ok: true, preview: p } : { ok: false, error: "invalid" };
}

// 배포: 배포 메모(필수)와 책임 확인을 서버에서도 확인한다. 메모는 DB 트리거도 한 번 더 막는다.
export async function publishTextAction(ws: string, textId: string, note: string, agreed: boolean, effectiveOn?: string, notify?: { to: "none" | "consenters"; unfavorable?: boolean; message?: string; reason?: string; reasonText?: string }): Promise<TermResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  const n = typeof note === "string" ? note.trim().slice(0, 500) : "";
  if (!n || agreed !== true || typeof textId !== "string" || !/^[0-9a-f-]{36}$/i.test(textId)) return { ok: false, error: "invalid" };
  // 시행일은 과거도 된다(과거 약관 이관). 형식과 실제 날짜만 서버에서 확인하고, 배포 시각은 DB 가 now() 로 남긴다.
  const eff = typeof effectiveOn === "string" && effectiveOn ? effectiveOn : undefined;
  if (eff && (!/^\d{4}-\d{2}-\d{2}$/.test(eff) || new Date(eff).toISOString().slice(0, 10) !== eff || eff < "1990-01-01" || eff > "2100-12-31")) return { ok: false, error: "invalid" };
  const to = notify?.to === "consenters" ? "consenters" : "none";
  const msg = typeof notify?.message === "string" ? notify.message.trim() : "";
  const why = noticeReason(notify?.reason, notify?.reasonText);
  if (msg.length > NOTICE_MAX || why === "invalid") return { ok: false, error: "invalid" };
  // 알림 선택은 DB 도 다시 확인한다(시행일이 7일, 불리한 변경은 30일보다 가까우면 notify_too_close 로 거절)
  let r: { item_id: string; effective_on: string; notify_at: string | null };
  try { r = await cmdConsent(ctx.workspace.id, ctx.account.id, "text_publish", { text_id: textId, deploy_note: n, ...(eff ? { effective_on: eff } : {}), notify: to, unfavorable: to === "consenters" && notify?.unfavorable === true, ...(msg ? { notice_message: msg } : {}), ...reasonArgs(why) }); }
  catch (e) { const c = noticeError(e); return { ok: false, error: c === "too_close" ? c : c === "fail" ? c : "invalid" }; }
  revalidatePath(`/console/${ws}`);
  if (to !== "consenters" || !r.notify_at) return { ok: true };
  // 배포는 끝났다. 알림 예약이 실패하면 배포를 되돌리지 않고 경고로 알린다
  try { await scheduleNotice(ctx.workspace.id, { type: "operator", id: ctx.account.id }, textId);
  } catch { return { ok: true, warn: "notify" }; }
  return { ok: true };
}

// 본문 길이: 서버 액션 한도 3MB(next.config) 안에서 글자 수로 50만 자(UTF-8 최대 1.5MB). DB 에는 길이 제한이 없다. 100KB 는 충분히 넘는다.
const MAX_BODY = 500_000;
const UUID = /^[0-9a-f-]{36}$/i;
const okBody = (b: unknown): b is string => typeof b === "string" && b.trim().length > 0 && b.length <= MAX_BODY;

// 초안 만들기: 항목마다 배포 전 초안은 하나만 둔다(화면이 하나만 보인다)
export async function createTextAction(ws: string, itemId: string, effectiveOn: string, body: string): Promise<TermResult & { id?: string }> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  if (typeof itemId !== "string" || !UUID.test(itemId) || !okBody(body) || typeof effectiveOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveOn) || new Date(effectiveOn).toISOString().slice(0, 10) !== effectiveOn || effectiveOn < "1990-01-01" || effectiveOn > "2100-12-31") return { ok: false, error: "invalid" };
  try {
    if (!(await getItem(ctx.workspace.id, itemId))) return { ok: false, error: "invalid" };
    if (await getDraft(ctx.workspace.id, itemId)) return { ok: false, error: "invalid" };
    const r = await cmdConsent<{ id?: string }>(ctx.workspace.id, ctx.account.id, "text_create", { item_id: itemId, effective_on: effectiveOn, body });
    revalidatePath(`/console/${ws}`);
    return { ok: true, id: r.id };
  } catch { return { ok: false, error: "fail" }; }
}

// 초안 고치기: 배포한 문구는 서버가 먼저 거절하고 DB 트리거가 한 번 더 막는다
export async function updateTextAction(ws: string, textId: string, body: string): Promise<TermResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  if (typeof textId !== "string" || !UUID.test(textId) || !okBody(body)) return { ok: false, error: "invalid" };
  try {
    const rows = must(await db().from("consent_texts").select("id,published_at").eq("workspace_id", ctx.workspace.id).eq("id", textId).limit(1)) as { id: string; published_at: string | null }[];
    if (!rows[0] || rows[0].published_at) return { ok: false, error: "invalid" };
    await cmdConsent(ctx.workspace.id, ctx.account.id, "text_update", { text_id: textId, body });
  } catch { return { ok: false, error: "fail" }; }
  revalidatePath(`/console/${ws}`);
  return { ok: true };
}

// 안내 메일 보내는 때 저장(D27). Business 가 아니면 거절한다(D33). 값은 workspaces.settings.term 에 합쳐 쓴다.
// cmd_consent 는 동의 기록용이라 설정은 다른 설정 화면처럼 workspaces 에 직접 쓴다.
export async function saveNoticeAction(ws: string, patch: { result?: string; reconfirm?: number }): Promise<TermResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  const r = applyNotice(ctx.workspace.settings, ctx.workspace, patch);
  if (!r.ok) return { ok: false, error: r.code === "invalid" ? "invalid" : "forbidden" };
  try { must(await db().from("workspaces").update({ settings: { ...ctx.workspace.settings, term: r.term } }).eq("id", ctx.workspace.id).select("id").single()); } catch { return { ok: false, error: "fail" }; }
  revalidatePath(`/console/${ws}`, "layout");
  return { ok: true };
}

// 자동 통지, 재확인, quiry 표시 스위치. 콘솔 saveTermSettings 와 같은 규칙(Business 만, 켤 때 발송 필요)으로 같은 settings.term 에 쓰고 같은 설정 변경 이벤트를 남긴다.
// ponytail: 읽고 쓰는 사이에 다른 설정 저장이 끼면 되돌아간다(콘솔 쪽과 같다)
export async function saveTermSwitchAction(ws: string, patch: TermPatch, withSend = false): Promise<{ ok: boolean; code?: "forbidden" | "needs_send" | "fail" }> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, code: "forbidden" };
  const p: TermPatch = { showQuiry: typeof patch.showQuiry === "boolean" ? patch.showQuiry : undefined, autoNotice: typeof patch.autoNotice === "boolean" ? patch.autoNotice : undefined, reconfirm: typeof patch.reconfirm === "boolean" ? patch.reconfirm : undefined };
  try {
    const row = must(await db().from("workspaces").select("plan,plan_override,settings,workspace_app_packs(pack)").eq("id", ctx.workspace.id).single()) as { plan: string; plan_override: unknown; workspace_app_packs?: { pack: string }[]; settings: Record<string, unknown> | null };
    const r = applyTerm(row.settings, row, p, ctx.account.id, new Date());
    if (!r.ok) return { ok: false, code: "forbidden" };
    let settings: Record<string, unknown> = { ...(row.settings ?? {}), term: r.term };
    if (p.autoNotice || p.reconfirm) {
      const needs = enableNeeds("term.auto_notice", servicesOn(settings));
      if (needs.length && !withSend) return { ok: false, code: "needs_send" };
      if (needs.length) settings = { ...settings, services: { ...servicesOn(settings), ...Object.fromEntries(needs.map((n) => [n, true])) } };
    }
    must(await db().from("workspaces").update({ settings }).eq("id", ctx.workspace.id).select("id"));
    await emitSettingsUpdated(ctx.workspace.id, ctx.account.id, ["term"]);
  } catch { return { ok: false, code: "fail" }; }
  revalidatePath(`/console/${ws}`, "layout");
  return { ok: true };
}

// 가져오기 모달의 원본 사이트 항목. 배포한 적 없는 항목은 고를 수 없고(published=false), 대상 사이트에 같은 기본 템플릿이 있는지와 그 초안이 있는지를 함께 준다.
export type CopyRow = { id: string; name: string; template_key: string | null; version: string | null; mode: "new" | "draft" | "over" };
export async function copyCandidatesAction(ws: string, fromId: string, toId: string): Promise<CopyRow[] | null> {
  const ctx = await guard(ws);
  if (!ctx || fromId === toId || !(await siteOf(ctx.workspace.id, fromId)) || !(await siteOf(ctx.workspace.id, toId))) return null;
  const [src, tgt] = await Promise.all([listItems(ctx.workspace.id, fromId), listItems(ctx.workspace.id, toId)]);
  return Promise.all(src.map(async (it) => {
    const m = it.template_key ? tgt.find((x) => x.template_key === it.template_key) : undefined;
    const mode = !m ? "new" : (await getDraft(ctx.workspace.id, m.id)) ? "over" : "draft";
    return { id: it.id, name: it.name, template_key: it.template_key, version: it.version, mode };
  }));
}

// 가져오기: 고른 원본 항목의 최신 배포 문구를 대상 사이트 초안으로. 이미 초안이 있는 항목은 모달에서 고른 것만 바꾼다(cmd_consent_import).
export async function importItemsAction(ws: string, fromId: string, toId: string, itemIds: string[]): Promise<TermResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  if (!Array.isArray(itemIds) || !itemIds.length || itemIds.length > 50 || !itemIds.every((x) => typeof x === "string" && UID.test(x)) || fromId === toId || !(await siteOf(ctx.workspace.id, fromId)) || !(await siteOf(ctx.workspace.id, toId))) return { ok: false, error: "invalid" };
  try { await importConsentItems(ctx.workspace.id, ctx.account.id, fromId, toId, itemIds, itemIds); } catch { return { ok: false, error: "fail" }; }
  revalidatePath(`/console/${ws}`);
  return { ok: true };
}
