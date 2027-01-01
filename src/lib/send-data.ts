import { claimableState } from "./claimable-limits";
import { consentEvidence } from "@/lib/consent-evidence";
import { loadPlanTable } from "./plan-load";
import "server-only";
import { db, must, readAll, rpc } from "./db";
import { randomId, createLink } from "./link-data";
import { baseUrl, sendBaseUrl, shortUrl } from "./base-url";
import { featureAvailable, servicesOn } from "./services-on";
import { hideBrandOf } from "./brand";
import { t, type Locale } from "./i18n";
import { MAIL_DOMAIN } from "./mail-addr";
import { termFromChosen } from "./term-settings";
import { AD_KEYS as AD_ITEM_KEYS } from "./consent-items-keys";
import { noticeSchedule } from "./term-notice-rule";
import { versionName } from "./term-version";
import { cleanBlocks, fillVarsText, hasConsentAsk, linkUrls, promoWord, preflight, renderMail, withPurpose, type Block, type Sender, type SendCheck } from "./send-blocks";
import { PICK_MAX, cleanCond, cleanIds, consentFilter, finalIds, isNight, systemCtx, type AudCond, type ConsentExcluded } from "./send-audience";
import { cleanSendSettings } from "./app-settings";
import type { ConsoleCtx } from "./console-auth";
import { dropUnfilled, usesFields, type Vars } from "./send-vars";
import { blockTexts } from "./send-compose-vars";
import { fieldValuesOf, listFieldDefs } from "./lead";

// quiry 센드(send.quiry.me) 데이터와 발송. 콘솔 화면, 서버 액션, MCP 도구, 보내기 작업이 같은 함수를 쓴다.
// 쓰기는 모두 cmd_send_* 로 한다(이벤트가 함께 남는다). 읽기는 workspace_id 로 묶는다.
// 받는 사람은 보낼 때마다 고른다(구독자 목록은 없다). 받기를 끈 고객과 반송된 주소는 고를 때와 보내기 직전에 두 번 뺀다.

export type SendActor = { type: "operator"; id: string } | { type: "token"; id: string; via?: string } | { type: "system" };
// contacts: pick 이 있으면 체크한 고객만 받는다(cond 는 고를 때 후보를 좁힌 조건). pick 이 없는 옛 값은 조건(cond)으로 고른 고객에서 직접 뺀 사람(out)을 빼고 직접 더한 사람(add)을 넣는다. tag_ids 와 has_email 은 1단계에서 저장한 옛 형식이다
export type Audience = { mode?: "contacts" | "file" | "manual"; cond?: AudCond; out?: string[]; add?: string[]; pick?: string[]; tag_ids?: string[]; has_email?: boolean; emails?: { email: string; name?: string }[] };
export type SendRow = {
  id: string; workspace_id: string; kind: "mail"; status: "draft" | "scheduled" | "sending" | "sent" | "canceled";
  subject: string; preheader: string; purpose: "general" | "ad" | null; widget_id?: string | null; blocks: Block[]; audience: Audience; links: Record<string, { hash: string; link_id: string }>;
  scheduled_at: string | null; started_at: string | null; sent_at: string | null; recipient_count: number; excluded: { off?: number; bounced?: number; marketing?: number; night?: number; consent?: number; vars?: number };
  test_sent_at: string | null; created_by: string | null; created_at: string; updated_at: string; carried_at: string | null;
  group_kind: GroupKind | null; group_key: string | null;
  // 가져온 발송(import_id 가 있다)의 수치. send_recipients 의 실제 기록과 섞지 않는다
  import_id: string | null; imported_recipients: number | null; imported_open_rate: number | null; imported_click_rate: number | null;
};
const COLS = "id,workspace_id,kind,status,subject,preheader,purpose,blocks,audience,links,scheduled_at,started_at,sent_at,recipient_count,excluded,test_sent_at,created_by,created_at,updated_at,carried_at,group_kind,group_key,widget_id,import_id,imported_recipients,imported_open_rate,imported_click_rate";
export type GroupKind = "change" | "reconfirm" | "result";

export class SendError extends Error {
  constructor(public code: "not_found" | "not_draft" | "not_scheduled" | "disabled" | "no_recipients" | "check" | "past" | "forbidden_sender" | "domain_required" | "system_locked" | "suspended" | "invalid" | "ad_ack" | "limit" | "credit_short" | "not_member" | "imported" | "sender_required", public checks: SendCheck[] = []) { super(`send_${code}`); }
}
const actorJson = (a: SendActor) => a;

// ---- 워크스페이스 바탕(연동 값, 보내는 사람 정보) ----
export type SendWs = { id: string; slug: string; name: string; plan: string; plan_override?: unknown; workspace_app_packs?: { pack: string }[]; hide_brand: boolean; send_enabled: boolean; link_enabled: boolean; sender: Sender; accent: string | null; locked: boolean; ses_tenant_name?: string | null; send_domain?: string | null; send_from_local?: string | null; logo?: string | null; viaTerm?: boolean };
// 발송 From 의 출처: 워크스페이스의 첫 보내는 사람(send_senders) 중 도메인이 verified 인 것. 없으면 옛 send_domain_id 로 폴백한다.
// ponytail: 발송마다 보내는 사람을 고르는 곳이 아직 없어 가장 먼저 만든 사람을 쓴다
async function sendFromOf(wsId: string, legacyDomainId: string | null, legacyLocal: string | null): Promise<{ domain: string | null; local: string | null }> {
  const ss = must(await db().from("send_senders").select("local_part,domain_id").eq("workspace_id", wsId).order("created_at", { ascending: true })) as { local_part: string; domain_id: string }[];
  if (ss.length) {
    const ds = must(await db().from("send_mail_domains").select("id,domain").eq("workspace_id", wsId).eq("status", "verified")) as { id: string; domain: string }[];
    for (const s of ss) { const d = ds.find((x) => x.id === s.domain_id); if (d) return { domain: d.domain, local: s.local_part }; }
  }
  const d = legacyDomainId ? (must(await db().from("send_mail_domains").select("domain").eq("id", legacyDomainId).eq("status", "verified").maybeSingle()) as { domain: string } | null) : null;
  return { domain: d?.domain ?? null, local: legacyLocal };
}
// 고지 메일의 보내는 사람: 항목이 속한 사이트의 이름과, 그 사이트에 연결한 보내는 사람. 연결이 없거나 도메인이 verified 가 아니면 워크스페이스 첫 보내는 사람(null 이면 호출자가 그대로 쓴다)
// 약관 메일의 From 주소도 여기서 정한다: 쓸 수 있는 인증 도메인이 없거나 사이트가 골랐으면 noreply@term.quiry.me(term=true). 임시 워크스페이스는 term 주소를 쓰지 않는다
// 처리 결과, 재확인 메일의 제목과 표에 쓰는 이름과 회사. 보내는 사람을 연결한 사이트만 사이트 값이고 나머지는 워크스페이스 값이다
export type NoticeNames = { site: string; company?: string };
export type NoticeFrom = { site: string; widgetId: string | null; name: string | null; address: string | null; replyTo: string | null; domain: string | null; local: string | null; footer: Sender; linked: boolean; term: boolean; ownAddress: string | null; logo?: string | null; names: NoticeNames; foreign: boolean };
// 워크스페이스 공통 값(send_sender)은 첫 보내는 사람 F의 값, 첫 주소는 sendFromOf 가 고르는 첫 인증 도메인 사람 V의 값이다.
// 사이트가 둘 이상이고 F나 V가 다른 사이트에만 연결돼 있으면 그 사이트에게는 남의 값이다. F가 연결된 사이트의 공통 값은 항상 자기 값이다.
// address: 첫 주소를 쓸 수 없는가(사이트가 V에 연결돼 있으면 쓴다). F가 연결된 사이트도 F의 도메인 인증이 풀려 V가 다른 사이트에만 연결된 사람이면 쓸 수 없다
async function foreignTo(wsId: string, widgetId: string): Promise<{ values: boolean; address: boolean }> {
  const no = { values: false, address: false };
  const ss = must(await db().from("send_senders").select("id,domain_id").eq("workspace_id", wsId).order("created_at", { ascending: true })) as { id: string; domain_id: string }[];
  if (!ss.length) return no;
  if ((must(await db().from("widgets").select("id").eq("workspace_id", wsId).limit(2)) as { id: string }[]).length < 2) return no;
  const links = must(await db().from("send_sender_sites").select("sender_id,widget_id").eq("workspace_id", wsId)) as { sender_id: string; widget_id: string }[];
  const ds = must(await db().from("send_mail_domains").select("id").eq("workspace_id", wsId).eq("status", "verified")) as { id: string }[];
  const sitesOf = (id?: string) => links.filter((l) => l.sender_id === id).map((l) => l.widget_id);
  const f = sitesOf(ss[0].id), v = sitesOf(ss.find((s) => ds.some((d) => d.id === s.domain_id))?.id);
  const values = !f.includes(widgetId) && (f.length > 0 || (v.length > 0 && !v.includes(widgetId)));
  return { values, address: (values || v.length > 0) && !v.includes(widgetId) };
}
// 작성 화면에서 고른 보내는 사람: sends.widget_id 사이트에 연결한 사람이 첫 보내는 사람이 아닐 때만 돌려준다. 첫 사람(기본값)은 주소를 sendFromOf 가 고르고 값은 withFirstSender 가 채운다
async function pickedSender(s: Pick<SendRow, "workspace_id" | "group_kind" | "widget_id">): Promise<{ local: string; domain: string | null } | null> {
  if (s.group_kind || !s.widget_id) return null;
  const l = (must(await db().from("send_sender_sites").select("sender_id").eq("workspace_id", s.workspace_id).eq("widget_id", s.widget_id).limit(1)) as { sender_id: string }[])[0];
  if (!l) return null;
  const first = (must(await db().from("send_senders").select("id").eq("workspace_id", s.workspace_id).order("created_at", { ascending: true }).limit(1)) as { id: string }[])[0];
  if (first?.id === l.sender_id) return null;
  const x = must(await db().from("send_senders").select("local_part,domain_id").eq("workspace_id", s.workspace_id).eq("id", l.sender_id).maybeSingle()) as { local_part: string; domain_id: string } | null;
  if (!x) return null;
  const d = must(await db().from("send_mail_domains").select("domain").eq("workspace_id", s.workspace_id).eq("id", x.domain_id).eq("status", "verified").maybeSingle()) as { domain: string } | null;
  return { local: x.local_part, domain: d?.domain ?? null };
}
// 일반, 광고 발송을 막는 이유. 고른 사람이나 첫 보내는 사람의 도메인 인증이 풀려 남의 주소만 남았거나, 고른 사이트에 연결한 사람이 없고 첫 보내는 사람의 값이 남의 값이면 보내지 않는다(다른 주소나 term 주소로 바꾸지 않는다)
async function senderBlock(s: Pick<SendRow, "workspace_id" | "group_kind" | "widget_id">): Promise<"sender_required" | "domain_required" | null> {
  if (s.group_kind) return null;
  const site = await sendSiteId(s.workspace_id, s); // 고르지 않았으면 첫 보내는 사람의 사이트다
  if (!site) return null;
  const other = await foreignTo(s.workspace_id, site);
  const linked = must(await db().from("send_sender_sites").select("sender_id").eq("workspace_id", s.workspace_id).eq("widget_id", site).limit(1)) as unknown[];
  if (!linked.length) return other.values ? "sender_required" : null;
  const p = await pickedSender(s);
  return (p ? !p.domain : other.address) ? "domain_required" : null;
}
export async function noticeFromSite(wsId: string, widgetId: string | null): Promise<NoticeFrom> {
  const ws = await loadSendWs(wsId);
  const wg = widgetId ? (must(await db().from("widgets").select("name,display_name,favicon_url,favicon_png").eq("workspace_id", wsId).eq("id", widgetId).maybeSingle()) as { name: string | null; display_name: string | null; favicon_url?: string | null; favicon_png?: string | null } | null) : null;
  const other = widgetId ? await foreignTo(wsId, widgetId) : { values: false, address: false };
  const foreign = other.values;
  const site = (wg?.display_name || wg?.name || "").trim() || (foreign ? ws.name : ws.sender.from_name || ws.name);
  type Linked = { name: string; local_part: string; domain_id: string; reply_to?: string | null; company?: string | null; address?: string | null; contact?: string | null };
  let linked: Linked | null = null;
  let linkedDomain: string | null = null;
  if (widgetId) {
    const l = must(await db().from("send_sender_sites").select("sender_id").eq("workspace_id", wsId).eq("widget_id", widgetId).limit(1)) as { sender_id: string }[];
    linked = l[0] ? (must(await db().from("send_senders").select("*").eq("workspace_id", wsId).eq("id", l[0].sender_id).maybeSingle()) as Linked | null) : null;
    const d = linked ? (must(await db().from("send_mail_domains").select("domain").eq("workspace_id", wsId).eq("id", linked.domain_id).eq("status", "verified").maybeSingle()) as { domain: string } | null) : null;
    linkedDomain = d?.domain ?? null;
  }
  const own = linkedDomain ?? (other.address ? null : ws.send_domain ?? null);
  const row = widgetId ? (must(await db().from("workspaces").select("settings,mail_reply_to").eq("id", wsId).maybeSingle()) as { settings?: unknown; mail_reply_to?: string | null } | null) : null;
  const chosen = widgetId ? termFromChosen(row?.settings, widgetId) : false;
  const term = (!own || chosen) && (await claimableState(ws)) === "none";
  // 연결한 보내는 사람의 도메인 인증이 풀려 있어도 term 주소로 나갈 때는 그 사람의 이름과 답장 주소를 쓴다
  const sender = linkedDomain || term ? linked : null;
  // 남의 값이면 공통 값을 하나도 쓰지 않는다(버튼 색만 남긴다). 빈 칸은 사이트 이름, 워크스페이스 답장 주소와 이름으로 채우거나 비운다
  const common: Sender = foreign ? { btn_color: ws.sender.btn_color, from_name: site, reply_to: row?.mail_reply_to || undefined, company: ws.name } : ws.sender;
  const name = sender?.name || (sender && !foreign ? null : common.from_name || null);
  const domain = term ? MAIL_DOMAIN.term : own, local = term ? "noreply" : (linkedDomain ? linked!.local_part : ws.send_from_local) ?? null;
  const address = domain ? `${local || "noreply"}@${domain}` : null;
  const ownAddress = own ? `${(linkedDomain ? linked!.local_part : ws.send_from_local) || "noreply"}@${own}` : null; // 사이트 설정을 자기 도메인으로 두면 쓰는 주소
  // 필드마다 따로 폴백한다: 보내는 사람 값이 비어 있으면 워크스페이스 공통 값을 쓴다
  const replyTo = sender?.reply_to || common.reply_to || null;
  const footer: Sender = { ...common, from_name: name ?? undefined, reply_to: replyTo ?? undefined, company: sender?.company || common.company, address: sender?.address || common.address, contact: sender?.contact || common.contact };
  // 맨 위 그림: 사이트 아이콘, 없으면 워크스페이스 로고(메일 앱이 못 그리는 svg 는 뺀다)
  let logo = wg?.favicon_url || wg?.favicon_png ? `${baseUrl()}/api/favicon/${widgetId}?s=96` : null;
  if (!logo) {
    const th = must(await db().from("workspaces").select("theme").eq("id", wsId).maybeSingle()) as { theme?: { logo?: { light?: unknown } } | null } | null;
    const l = th?.theme?.logo?.light;
    if (typeof l === "string" && /^https:\/\/.+\.(png|jpe?g|webp)$/i.test(l)) logo = l;
  }
  const names: NoticeNames = sender || foreign ? { site, company: footer.company } : { site: ws.name, company: ws.sender.company };
  return { site, widgetId, name, address, replyTo, domain, local, footer, linked: !!sender, term, ownAddress, logo, names, foreign };
}
export async function noticeFromItem(wsId: string, itemId: string): Promise<NoticeFrom> {
  const it = must(await db().from("consent_items").select("widget_id").eq("workspace_id", wsId).eq("id", itemId).maybeSingle()) as { widget_id: string | null } | null;
  return noticeFromSite(wsId, it?.widget_id ?? null);
}
// 그룹 발송(change)이 사이트의 보내는 사람과 로고로 나가게 ws 를 덮는다. 연결이 없으면 보내는 사람은 ws 그대로다(남의 값이면 전부 덮는다)
export const withNoticeFrom = (ws: SendWs, f: NoticeFrom): SendWs => {
  const w = f.linked || f.foreign ? { ...ws, send_domain: f.domain, send_from_local: f.local, sender: { ...f.footer, reply_to: f.replyTo ?? f.footer.reply_to } } : f.domain ? ws : noFrom(ws);
  const v = f.term ? withTermFrom(w) : w;
  return f.logo ? { ...v, logo: f.logo } : v;
};
// 쓸 수 있는 주소가 없는 ws. 첫 인증 도메인 사람의 주소가 남지 않게 지운다
const noFrom = (ws: SendWs): SendWs => ({ ...ws, send_domain: null, send_from_local: null });
const withTermFrom = (ws: SendWs): SendWs => ({ ...ws, send_domain: MAIL_DOMAIN.term, send_from_local: "noreply", viaTerm: true });
export async function loadSendWs(wsId: string): Promise<SendWs> {
  await loadPlanTable();
  const w = must(await db().from("workspaces").select("id,slug,name,plan,plan_override,hide_brand,settings,send_sender,locked_at,ses_tenant_name,send_domain_id,send_from_local,workspace_app_packs(pack)").eq("id", wsId).single()) as
    { send_domain_id?: string | null; send_from_local?: string | null; ses_tenant_name?: string | null; id: string; slug: string; name: string; plan: string; plan_override: unknown; workspace_app_packs?: { pack: string }[]; hide_brand: boolean | null; settings: Record<string, unknown> | null; send_sender: Sender | null; locked_at: string | null };
  const on = servicesOn(w.settings);
  const d = await sendFromOf(wsId, w.send_domain_id ?? null, w.send_from_local ?? null);
  return { send_domain: d.domain, send_from_local: d.local, id: w.id, slug: w.slug, name: w.name, plan: w.plan, plan_override: w.plan_override, workspace_app_packs: w.workspace_app_packs, hide_brand: hideBrandOf({ plan: w.plan, plan_override: w.plan_override, workspace_app_packs: w.workspace_app_packs, hide_brand: w.hide_brand }, "send"), send_enabled: on.send, link_enabled: on.link, sender: w.send_sender ?? {}, accent: null, locked: !!w.locked_at, ses_tenant_name: w.ses_tenant_name };
}
export async function sendEnabled(wsId: string): Promise<boolean> {
  const w = must(await db().from("workspaces").select("settings").eq("id", wsId).maybeSingle()) as { settings: Record<string, unknown> | null } | null;
  return servicesOn(w?.settings).send;
}
// 설정 변경 이벤트(internal). 설정 화면과 작성 화면의 발신자 저장이 같은 모양을 쓴다
export const settingsUpdatedArgs = (wsId: string, account: string, keys: string[]) => ({
  p_ws: wsId, p_type: "workspace.settings_updated", p_agg_type: "workspace", p_agg_id: wsId, p_actor: { type: "operator", id: account }, p_payload: { keys, visibility: "internal" },
});
export async function emitSettingsUpdated(wsId: string, account: string, keys: string[]): Promise<void> {
  await rpc("emit_event", settingsUpdatedArgs(wsId, account, keys));
}
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
export async function saveSender(wsId: string, input: Sender): Promise<Sender> {
  const cur = (must(await db().from("workspaces").select("send_sender").eq("id", wsId).single()) as { send_sender: Sender | null }).send_sender ?? {};
  const s: Sender = { ...cur };
  for (const k of ["company", "address", "contact"] as const) if (k in input) s[k] = clip(input[k], k === "address" ? 200 : 100);
  Object.assign(s, cleanSendSettings(input as Record<string, unknown>)); // 설정 화면과 작성 화면이 같은 값을 나눠 쓴다: 들어온 키만 바꾼다
  must(await db().from("workspaces").update({ send_sender: s }).eq("id", wsId).select("id"));
  return s;
}

// ---- 연동: 센드 켜고 끄기 ----
export async function scheduledCount(wsId: string): Promise<number> {
  const r = await db().from("sends").select("id", { count: "exact", head: true }).eq("workspace_id", wsId).eq("status", "scheduled").is("deleted_at", null);
  return r.count ?? 0;
}
// 연동에서 센드를 끌 때 부른다: 예약된 발송을 모두 취소하고 건수를 돌려준다. 보낸 기록과 고객의 받기 값은 지우지 않는다
export async function cancelScheduledOnOff(wsId: string, actor: SendActor): Promise<number> {
  return rpc<number>("cmd_send_cancel_all", { p_ws: wsId, p_actor: actorJson(actor) });
}

// ---- 고객의 메일 받기 값 ----
export async function setMailPref(wsId: string, actor: SendActor, contactId: string, off: boolean, via: "console" | "api" | "inbox" | "widget" | "link" = "console"): Promise<boolean> {
  return rpc<boolean>("cmd_send_pref", { p_ws: wsId, p_actor: actorJson(actor), p_contact: contactId, p_channel: "mail", p_off: off, p_via: via });
}

// ---- 목록, 만들기, 고치기 ----
export type SendListItem = SendRow & { opened: number; clicked: number; replied: number; sent: number };
export type SendFilter = "all" | "scheduled" | "sent" | "draft";
export type SendLine = { send: SendListItem; sys?: undefined } | { send?: undefined; sys: SystemDelivery };
// 목록 한 쪽. 순서와 자르기는 DB(send_list_page)가 한다. next 는 다음 줄이 있을 때의 이어 읽기 자리(before 로 넘긴다)
export async function listSends(wsId: string, o: { filter?: SendFilter; sys?: boolean; imported?: boolean; before?: { at: string; id: string }; offset?: number; limit: number }): Promise<{ lines: SendLine[]; next: { at: string; id: string } | null }> {
  const found = await rpc<{ id: string; sys: boolean; at: string }[]>("send_list_page", { p_ws: wsId, p_tab: o.filter ?? "all", p_sys: !!o.sys, p_imported: o.imported ?? null, p_before_at: o.before?.at ?? null, p_before_id: o.before?.id ?? null, p_offset: o.offset ?? 0, p_limit: o.limit + 1 });
  const page = found.slice(0, o.limit);
  // id 를 주소에 실어 조회하므로 100개씩 나눈다(200개를 한 번에 실으면 URI too long)
  const chunks = (sys: boolean) => { const all = page.filter((x) => x.sys === sys).map((x) => x.id); return Array.from({ length: Math.ceil(all.length / 100) }, (_, i) => all.slice(i * 100, (i + 1) * 100)); };
  const [sends, sys] = await Promise.all([
    Promise.all(chunks(false).map(async (c) => must(await db().from("sends").select(COLS).eq("workspace_id", wsId).in("id", c)) as SendRow[])).then((r) => r.flat()),
    Promise.all(chunks(true).map((c) => systemDeliveries(wsId, c))).then((r) => r.flat()),
  ]);
  const items = await Promise.all(sends.map(async (r): Promise<SendListItem> => ({ ...r, ...(!r.import_id && (r.status === "sent" || r.status === "sending") ? await counts(r.id) : { opened: 0, clicked: 0, replied: 0, sent: 0 }) })));
  const sendById = new Map(items.map((x) => [x.id, x])), sysById = new Map(sys.map((x) => [x.id, x]));
  const lines = page.flatMap((x): SendLine[] => {
    const send = sendById.get(x.id), d = sysById.get(x.id);
    return send ? [{ send }] : d ? [{ sys: d }] : []; // 두 조회 사이에 지워진 줄은 뺀다
  });
  const last = page[page.length - 1];
  return { lines, next: found.length > o.limit && last ? { at: last.at, id: last.id } : null };
}
// 탭의 수. 목록에서 읽은 줄과 따로 센다. 시스템 알림 보기를 켜면 전체와 보냄에 함께 센다
export async function sendCounts(wsId: string, sys: boolean): Promise<Record<SendFilter, number>> {
  const base = () => db().from("sends").select("id", { count: "exact", head: true }).eq("workspace_id", wsId).is("deleted_at", null);
  const [all, scheduled, sent, draft, system] = await Promise.all([
    base(), base().in("status", ["scheduled", "sending"]), base().eq("status", "sent"), base().eq("status", "draft"),
    sys ? db().from("send_deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", wsId).eq("status", "sent").not("sent_at", "is", null) : null,
  ]);
  const n = (r: { count: number | null; error: unknown } | null) => { if (r?.error) throw r.error; return r?.count ?? 0; };
  return { all: n(all) + n(system), scheduled: n(scheduled), sent: n(sent) + n(system), draft: n(draft) };
}
// 시스템 알림(문의 답변 알림 메일과 문자)의 건별 발송. 목록에서 보통 발송과 같은 줄로 섞어 보이려고 한 건을 한 줄로 바꾼다.
export type SystemDelivery = { id: string; channel: "mail" | "sms"; subject: string; sent_at: string; opened: boolean; clicked: boolean; system_template: boolean };
async function systemDeliveries(wsId: string, ids: string[]): Promise<SystemDelivery[]> {
  const r = must(await db().from("send_deliveries").select("id,channel,subject,sent_at,opened_at,clicked_at,source").eq("workspace_id", wsId).in("id", ids)) as
    { id: string; channel: "mail" | "sms"; subject: string; sent_at: string; opened_at: string | null; clicked_at: string | null; source: string }[];
  // system_template: 시스템 템플릿(send_templates)을 읽어 만든 본문으로 나간 메일. 화면은 모두 "시스템 안내"로 표시한다
  return r.map((d) => ({ id: d.id, channel: d.channel, subject: d.subject, sent_at: d.sent_at, opened: !!d.opened_at, clicked: !!d.clicked_at, system_template: d.source === "system_template" }));
}
async function counts(sendId: string) {
  const base = () => db().from("send_recipients").select("id", { count: "exact", head: true }).eq("send_id", sendId);
  const [sent, opened, clicked, replied] = await Promise.all([
    base().eq("status", "sent"), base().not("opened_at", "is", null), base().not("clicked_at", "is", null), base().not("replied_at", "is", null),
  ]);
  return { sent: sent.count ?? 0, opened: opened.count ?? 0, clicked: clicked.count ?? 0, replied: replied.count ?? 0 };
}
export async function getSend(wsId: string, id: string): Promise<SendRow | null> {
  const r = await db().from("sends").select(COLS).eq("id", id).eq("workspace_id", wsId).is("deleted_at", null).maybeSingle();
  if (r.error?.code === "22P02") return null; // uuid 모양이 아닌 값
  return (must(r) as SendRow | null) ?? null;
}
export async function createSend(wsId: string, actor: SendActor, input: { subject?: string; blocks?: unknown; from?: string } = {}): Promise<SendRow> {
  const r = await db().rpc("cmd_send_create", { p_ws: wsId, p_actor: actorJson(actor), p_subject: clip(input.subject, 200), p_blocks: cleanBlocks(input.blocks), p_from: input.from ?? null });
  if (r.error) throw mapRpc(r.error); // 가져온 발송은 본문이 없어 DB 가 복사를 거절한다(send_imported)
  return (await getSend(wsId, r.data as string))!;
}
export function cleanAudience(a: unknown): Audience {
  const o = (a && typeof a === "object" ? a : {}) as Audience;
  const mode = o.mode === "file" || o.mode === "manual" ? o.mode : "contacts";
  const out: Audience = { mode };
  if (mode === "contacts") {
    const legacy = !o.cond && (Array.isArray(o.tag_ids) || o.has_email !== undefined);
    out.cond = cleanCond(legacy ? { tag: o.tag_ids, contact: o.has_email === false ? [] : ["email"] } : o.cond);
    if (Array.isArray(o.pick)) out.pick = cleanIds(o.pick, PICK_MAX);
    else { out.out = cleanIds(o.out); out.add = cleanIds(o.add); }
  } else {
    const seen = new Set<string>();
    out.emails = [];
    for (const e of Array.isArray(o.emails) ? o.emails : []) {
      const email = clip(e?.email, 254).toLowerCase();
      if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) || seen.has(email)) continue;
      seen.add(email);
      out.emails.push({ email, name: clip(e?.name, 100) });
      if (out.emails.length >= 5000) break;
    }
  }
  return out;
}
export async function updateSend(wsId: string, id: string, patch: { subject?: string; preheader?: string; purpose?: string | null; widget_id?: string | null; blocks?: unknown; audience?: unknown }): Promise<SendRow> {
  const p: Record<string, unknown> = {};
  if (patch.subject !== undefined) p.subject = clip(patch.subject, 200);
  if (patch.preheader !== undefined) p.preheader = clip(patch.preheader, 200);
  if (patch.purpose !== undefined) p.purpose = patch.purpose === "general" || patch.purpose === "ad" ? patch.purpose : "";
  if (patch.widget_id !== undefined) p.widget_id = patch.widget_id ?? "";
  if (patch.blocks !== undefined) p.blocks = cleanBlocks(patch.blocks);
  if (patch.audience !== undefined) p.audience = (patch.audience as Audience | null)?.mode ? cleanAudience(patch.audience) : {}; // 받는 사람을 아직 안 고른 초안은 빈 값으로 둔다
  const r = await db().rpc("cmd_send_update", { p_ws: wsId, p_id: id, p_patch: p });
  if (r.error) throw mapRpc(r.error);
  return (await getSend(wsId, id))!;
}
export async function deleteSend(wsId: string, id: string) {
  const r = await db().rpc("cmd_send_delete", { p_ws: wsId, p_id: id });
  if (r.error) throw mapRpc(r.error);
}
function mapRpc(e: { code?: string; message: string }) {
  if (e.code === "P0002") return new SendError("not_found");
  if (/send_not_draft/.test(e.message)) return new SendError("not_draft");
  if (/send_not_scheduled/.test(e.message)) return new SendError("not_scheduled");
  if (/send_disabled/.test(e.message)) return new SendError("disabled");
  if (/send_no_recipients/.test(e.message)) return new SendError("no_recipients");
  if (/send_imported/.test(e.message)) return new SendError("imported");
  return Object.assign(new Error(e.message), { code: e.code });
}

// ---- 받는 사람 고르기 ----
export type Picked = { contact_id: string | null; email: string; name: string | null };
export type Resolved = { items: Picked[]; matched: number; off: number; bounced: number };
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));
type CRow = { id: string; name: string | null; send_mail_off_at: string | null };
type IRow = { contact_id: string; value: string; verified_at: string | null; bounced_at: string | null };

// 고객 묶음을 받는 사람으로 가린다: 메일 받기를 끈 고객(off)과 쓸 수 있는 주소가 없는 고객(bounced)을 센다
function classify(contacts: CRow[], idents: IRow[], needEmail: boolean, legal = false): Resolved {
  const by = new Map<string, IRow[]>();
  for (const i of idents) by.set(i.contact_id, [...(by.get(i.contact_id) ?? []), i]);
  const out: Resolved = { items: [], matched: 0, off: 0, bounced: 0 };
  const seen = new Set<string>();
  for (const c of contacts) {
    const ids = (by.get(c.id) ?? []).sort((a, b) => Number(!!b.verified_at) - Number(!!a.verified_at));
    if (!ids.length && needEmail) continue;
    if (!ids.length) continue; // 메일을 보내려면 주소가 있어야 한다
    out.matched++;
    if (c.send_mail_off_at && !legal) { out.off++; continue; } // legal: 법정 안내는 메일을 끈 고객에게도 보낸다
    const ok = ids.find((i) => !i.bounced_at);
    if (!ok) { out.bounced++; continue; }
    const key = ok.value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.items.push({ contact_id: c.id, email: ok.value, name: c.name });
  }
  return out;
}
async function loadContacts(wsId: string, ids: string[]) {
  const contacts: CRow[] = [], idents: IRow[] = [];
  for (const part of chunks(ids, 200)) {
    const [c, i] = await Promise.all([
      db().from("contacts").select("id,name,send_mail_off_at").eq("workspace_id", wsId).is("merged_into", null).in("id", part),
      db().from("contact_identities").select("contact_id,value,verified_at,bounced_at").eq("workspace_id", wsId).eq("kind", "email").in("contact_id", part),
    ]);
    contacts.push(...(must(c) as CRow[]));
    idents.push(...(must(i) as IRow[]));
  }
  return { contacts, idents };
}

// 고객 id 로 쓸 수 있는 받는 사람을 가린다(메일 받기를 끈 고객과 반송 주소는 뺀다)
export async function resolveContacts(wsId: string, ids: string[]): Promise<Picked[]> {
  const { contacts, idents } = await loadContacts(wsId, ids);
  return classify(contacts, idents, true).items;
}

// 고르기 미리보기와 보내기 확정이 같이 쓴다. 파일과 직접 입력의 새 주소는 contact_id 없이 돌려주고, 보내기를 확정할 때 고객으로 만든다
export async function resolveAudience(wsId: string, aud: Audience, ctx?: ConsoleCtx): Promise<Resolved> {
  const a = cleanAudience(aud);
  if (a.mode === "contacts") {
    const { ids, matched } = await finalIds(ctx ?? (await systemCtx(wsId)), { cond: a.cond ?? {}, pick: a.pick, out: a.out, add: a.add });
    const { contacts, idents } = await loadContacts(wsId, ids);
    const r = classify(contacts, idents, true);
    return { ...r, matched };
  }
  const emails = a.emails ?? [];
  const found = new Map<string, string>(); // 소문자 주소 -> 고객
  for (const part of chunks(emails.map((e) => e.email), 200)) {
    const r = must(await db().from("contact_identities").select("contact_id,value,verified_at").eq("workspace_id", wsId).eq("kind", "email").in("value", part)) as { contact_id: string; value: string; verified_at: string | null }[];
    for (const x of r.sort((p, q) => Number(!!p.verified_at) - Number(!!q.verified_at))) found.set(x.value.toLowerCase(), x.contact_id);
  }
  const { contacts, idents } = await loadContacts(wsId, [...new Set(found.values())]);
  const known = new Map(contacts.map((c) => [c.id, c]));
  const out: Resolved = { items: [], matched: emails.length, off: 0, bounced: 0 };
  const seenContact = new Set<string>();
  for (const e of emails) {
    const cid = found.get(e.email);
    if (!cid) { out.items.push({ contact_id: null, email: e.email, name: e.name || null }); continue; }
    const c = known.get(cid);
    if (!c) { out.items.push({ contact_id: null, email: e.email, name: e.name || null }); continue; }
    if (c.send_mail_off_at) { out.off++; continue; }
    const row = idents.find((i) => i.contact_id === cid && i.value.toLowerCase() === e.email);
    if (row?.bounced_at) { out.bounced++; continue; }
    if (seenContact.has(cid)) continue;
    seenContact.add(cid);
    out.items.push({ contact_id: cid, email: e.email, name: c.name ?? (e.name || null) });
  }
  return out;
}

export type TagOpt = { id: string; name: string; color: string };
export async function listTags(wsId: string): Promise<TagOpt[]> {
  return must(await db().from("contact_tags").select("id,name,color").eq("workspace_id", wsId).order("name")) as TagOpt[];
}

// ---- 메일 만들기 ----
const nameFallback = (L: Locale) => t(L, "send.mail.nameFallback");
// 치환자를 채울 글(제목, 미리 보기 글, 본문 조각)
export const mailTexts = (s: Pick<SendRow, "subject" | "preheader" | "blocks">) => [s.subject, s.preheader ?? "", ...blockTexts(s.blocks ?? [])];
// 받는 사람별 치환자 값: 이름, 이메일, 추가 필드(필드 이름 기준). 글에 필드 치환자가 없으면 필드 값을 읽지 않는다
// ponytail: 받는 사람 파일의 열(열.머리글)은 아직 저장하지 않아 cols 는 비어 있다
export async function varsFor(wsId: string, items: { contact_id: string | null; email: string; name: string | null }[], texts: string[]): Promise<Vars[]> {
  let byId = new Map<string, Record<string, string>>();
  if (usesFields(texts)) {
    const defs = await listFieldDefs(wsId);
    const vals = await fieldValuesOf(wsId, [...new Set(items.flatMap((i) => (i.contact_id ? [i.contact_id] : [])))]);
    byId = new Map([...vals].map(([cid, v]) => [cid, Object.fromEntries(defs.filter((d) => v[d.id]).map((d) => [d.name, v[d.id]]))]));
  }
  return items.map((i) => ({ name: i.name, email: i.email, fields: (i.contact_id && byId.get(i.contact_id)) || {}, cols: {} }));
}
function renderFor(ws: SendWs, s: Pick<SendRow, "subject" | "preheader" | "blocks"> & { purpose?: SendRow["purpose"] }, who: { name: string | null; unsubUrl: string; vars?: Vars }, linkMap: Record<string, string> | undefined, L: Locale) {
  return renderMail({
    subject: withPurpose(s.subject, s.purpose), preheader: s.preheader, blocks: s.blocks, name: who.name, vars: who.vars, nameFallback: nameFallback(L),
    sender: ws.sender, brandName: ws.sender.from_name || ws.name, logo: ws.logo, unsubUrl: who.unsubUrl, linkMap,
    replyNote: ws.sender.unsub_text || t(L, "send.mail.replyNote"), unsubLabel: t(L, "send.mail.unsub"), sentByLabel: ws.hide_brand ? null : t(L, "send.mail.sentBy"),
    ad: s.purpose === "ad" ? { prefix: t(L, "send.mail.adPrefix"), consent: t(L, "send.mail.adConsent"), pre: t(L, "send.mail.adPre"), tail: t(L, "send.mail.adTail") } : undefined,
  });
}
export function previewMail(ws: SendWs, s: Pick<SendRow, "subject" | "preheader" | "blocks" | "links"> & { purpose?: SendRow["purpose"] }, name: string | null, L: Locale, vars?: Vars) {
  const map = Object.fromEntries(Object.entries(s.links ?? {}).map(([u, l]) => [u, shortUrl(l.hash)]));
  return renderFor(ws, s, { name, unsubUrl: `${sendBaseUrl()}/u/preview`, vars }, map, L);
}
// 고지 미리보기: 실제 발송(withNoticeFrom -> renderFor, replyTo)과 같은 경로로 From, Reply-To, html, text 를 만든다. From 은 화면에 보이는 값이라 fromHeader 의 인코딩을 하지 않는다
export function renderNotice(ws0: SendWs, f: NoticeFrom, m: { subject: string; blocks: Block[] }, L: Locale = "ko") {
  const ws = withNoticeFrom(ws0, f);
  const { html, text } = renderFor(ws, { subject: m.subject, preheader: "", blocks: m.blocks } as never, { name: null, unsubUrl: `${sendBaseUrl()}/u/preview` }, undefined, L);
  let from: string | null = null;
  try { from = `${fromName(ws)} <${fromAddr(ws)}>`.trim(); } catch { /* 보내는 도메인이 아직 없으면 From 을 만들 수 없다 */ }
  return { from, replyTo: replyTo(ws, null) ?? null, html, text };
}
// 모든 워크스페이스의 일반 발송은 verified 도메인 주소로만 나간다(없으면 send_domain_required). 시험 발송만 quiry 공용 도메인(SES_FROM_DOMAIN)을 쓴다.
// ponytail: 주소 앞부분 기본값은 noreply. 보내는 사람 화면(send_senders)이 생기면 거기서 고른다
export const fromAddr = (ws: SendWs, test = false) => {
  if (test) return `noreply@${process.env.SES_FROM_DOMAIN || MAIL_DOMAIN.send}`;
  if (!ws.send_domain) throw new Error("send_domain_required");
  return `${ws.send_from_local || "noreply"}@${ws.send_domain}`;
};
// 표시 이름은 공백과 한글이 들어갈 수 있어 SES 가 주소로 오해하지 않게 ASCII 는 따옴표로 감싸고 그 밖은 RFC 2047 로 인코딩한다
const fromName = (ws: SendWs) => (ws.sender.from_name || ws.name).replace(/[<>"\\\r\n]/g, "").trim();
const fromHeader = (ws: SendWs, test = false) => {
  const n = fromName(ws);
  const d = !n ? "" : /^[\x20-\x7e]+$/.test(n) ? `"${n}" ` : `=?UTF-8?B?${Buffer.from(n, "utf8").toString("base64")}?= `;
  return `${d}<${fromAddr(ws, test)}>`;
};
// 답장 주소: 워크스페이스 답장 주소만 쓴다(답장 수신 경로는 없다)
const replyTo = (ws: SendWs, _token: string | null) => ws.sender.reply_to || undefined;

type Out = { system?: boolean; to: string; from: string; subject: string; html: string; text: string; replyTo?: string; unsubUrl?: string; tenant?: string | null };
export type Deliver = (m: Out) => Promise<{ id: string }>;
// SES: 계정 초당 14통을 넘지 않게 DB 공유 카운터(ses_rate_take)에서 자리를 얻고, 못 얻으면 알려 준 만큼 기다린다
// 인스턴스가 몇 개든 같은 표를 세므로 합이 한도를 넘지 않는다. 시험에서는 sesGate.take 를 바꿔 끼운다
const SES_PER_SEC = 14, SES_WINDOW_MS = 1050; // 타이머 오차 여유 50ms
// 시스템 메일(로그인 링크 등)은 같은 카운터를 쓰되 한도 전체를, 대량 발송은 SYSTEM_SLOTS 만큼 모자란 한도를 쓴다: 대량 발송이 가득 차도 시스템 메일 자리가 남는다
export const SYSTEM_SLOTS = 2;
export const sesGate = { take: (limit: number = SES_PER_SEC): Promise<number> => rpc<number>("ses_rate_take", { p_limit: limit, p_window_ms: SES_WINDOW_MS }) };
const sesThrottle = async (system = false) => {
  for (;;) {
    const wait = await sesGate.take(system ? SES_PER_SEC : SES_PER_SEC - SYSTEM_SLOTS);
    if (!wait) return;
    await new Promise((r) => setTimeout(r, wait));
  }
};
// Throttling(Maximum sending rate exceeded)은 받는 사람 잘못이 아니므로 큐로 되돌린다
export const isThrottle = (e: unknown) => {
  const x = e as { name?: string; message?: string } | null;
  return /Throttl|TooManyRequests/i.test(x?.name ?? "") || /Maximum sending rate exceeded|Throttling/i.test(x?.message ?? "");
};
export const THROTTLE_MAX = 6;
export const backoffSec = (attempts: number) => Math.min(60, 2 ** (attempts + 1)); // 2, 4, 8, 16, 32, 60 초
// 한 명의 발송 오류 처리: Throttling 이면 되돌리고(상한 뒤에는 failed), 그 밖은 바로 failed
// ---- 크레딧: 보내기 직전에 받는 사람 한 명(send_mail 10)을 잡고, 실패나 반송은 돌려준다 ----
// 같은 받는 사람 ref 로 다시 불러도 한 번만 빠진다(재시도, 이월). 잔액이 모자라도 막지 않고 부족분을 로그로만 남긴다(잠금은 별도 티켓).
// 장부 오류가 발송을 막지 않게 삼킨다. ponytail: 보낸 뒤 확정 단계 없이 수락 실패 때 반환하는 방식이라 SES 수락 뒤 프로세스가 죽으면 차감은 남는다.
export async function creditHold(ws: string, recipientId: string, call: typeof rpc = rpc): Promise<number> {
  try {
    const short = await call<number>("consume_credit", { p_ws: ws, p_meter: "send_mail", p_qty: 1, p_ref_type: "send_recipient", p_ref_id: recipientId });
    if (Number(short) > 0) console.log(`credit short ws=${ws} recipient=${recipientId} short=${short}`);
    return Number(short) || 0;
  } catch (e) { console.log(`credit hold error ws=${ws} recipient=${recipientId} ${(e as Error).message}`); return 0; }
}
export async function creditRelease(ws: string, recipientId: string, call: typeof rpc = rpc): Promise<void> {
  try { await call("credit_refund", { p_ws: ws, p_meter: "send_mail", p_ref_type: "send_recipient", p_ref_id: recipientId }); }
  catch (e) { console.log(`credit refund error ws=${ws} recipient=${recipientId} ${(e as Error).message}`); }
}
export async function settleError(r: { id: string; attempts: number; ws?: string }, e: unknown, call: typeof rpc = rpc): Promise<"queued" | "failed"> {
  const msg = (e as Error).message;
  if (isThrottle(e)) return ((await call<string | null>("cmd_send_requeue", { p_recipient: r.id, p_error: msg, p_delay_sec: backoffSec(r.attempts), p_max: THROTTLE_MAX })) ?? "failed") as "queued" | "failed";
  await call("cmd_send_mark", { p_recipient: r.id, p_status: "failed", p_provider: null, p_error: msg });
  if (r.ws) await creditRelease(r.ws, r.id, call);
  return "failed";
}
const sesSdk = () => require("@aws-sdk/client-sesv2") as typeof import("@aws-sdk/client-sesv2"); // eslint-disable-line @typescript-eslint/no-require-imports -- 필요할 때만 읽는다(resend 경로는 SDK 를 올리지 않는다)
let sesClient: { send: (c: unknown) => Promise<{ MessageId?: string }> } | null = null;
function getSes() {
  if (!sesClient) {
    const { SESv2Client } = sesSdk();
    const { awsCredentialsProvider } = require("@vercel/oidc-aws-credentials-provider") as typeof import("@vercel/oidc-aws-credentials-provider"); // eslint-disable-line @typescript-eslint/no-require-imports
    sesClient = new SESv2Client({ region: process.env.SES_REGION, credentials: awsCredentialsProvider({ roleArn: process.env.SES_ROLE_ARN! }) }) as unknown as typeof sesClient;
  }
  return sesClient!;
}
// 하루 한도(SendQuota): GetAccount 로 남은 양을 보고 60초 캐시한다. 시험에서는 sesQuota.fetch 를 바꿔 끼운다
export const sesQuota = {
  fetch: async (): Promise<{ max: number; used: number }> => {
    const { GetAccountCommand } = sesSdk();
    const r = (await getSes().send(new GetAccountCommand({}))) as { SendQuota?: { Max24HourSend?: number; SentLast24Hours?: number } };
    if (r.SendQuota?.Max24HourSend == null) throw new Error("ses_no_quota");
    return { max: r.SendQuota.Max24HourSend, used: r.SendQuota.SentLast24Hours ?? 0 };
  },
};
const QUOTA_TTL_MS = 60_000;
let quotaCache: { at: number; left: number; reserve: number } | null = null;
export const resetQuotaCache = () => { quotaCache = null; };
export const CARRY_DELAY_SEC = 3600; // SES 하루 한도는 24시간 이동 창이라 한 시간 뒤에 다시 본다
export const FALLBACK_BATCH = 100; // 조회 실패 시 한 번 부를 때 보내는 상한
// 대량 발송이 쓸 수 있는 남은 양 = 하루 남은 양 - 시스템 메일 몫(5%, 최소 50통). 조회에 실패하면 마지막으로 안 값을 쓰고, 그것도 없으면 null.
// 규칙: 조회 실패는 발송을 막지 않는다. 처음부터 모르면 호출 한 번에 FALLBACK_BATCH 통까지만 보낸다(null 을 받은 쪽이 센다).
export async function bulkLeft(now: number = Date.now()): Promise<number | null> {
  if (!quotaCache || now - quotaCache.at > QUOTA_TTL_MS) {
    try {
      const q = await sesQuota.fetch();
      quotaCache = { at: now, left: q.max - q.used, reserve: Math.max(50, Math.ceil(q.max * 0.05)) };
    } catch { if (quotaCache) quotaCache.at = now - QUOTA_TTL_MS + 10_000; /* 낡은 값으로 10초 더 버틴다 */ }
  }
  return quotaCache ? quotaCache.left - quotaCache.reserve : null;
}
const quotaSpent = (n: number) => { if (quotaCache) quotaCache.left -= n; };
const sesDeliver: Deliver = async (m) => {
  const { SendEmailCommand } = sesSdk();
  await sesThrottle(m.system);
  const res = await getSes().send(new SendEmailCommand({
    FromEmailAddress: m.from, Destination: { ToAddresses: [m.to] }, ReplyToAddresses: m.replyTo ? [m.replyTo] : undefined,
    ConfigurationSetName: process.env.SES_CONFIGURATION_SET || undefined, TenantName: m.tenant || undefined,
    Content: { Simple: {
      Subject: { Data: m.subject, Charset: "UTF-8" }, Body: { Html: { Data: m.html, Charset: "UTF-8" }, Text: { Data: m.text, Charset: "UTF-8" } },
      Headers: m.unsubUrl ? [{ Name: "List-Unsubscribe", Value: `<${m.unsubUrl.replace("/u/", "/api/send/unsub/")}>` }, { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" }] : undefined, // 시스템 메일은 수신 거부 헤더가 없다
    } },
  }));
  if (!res.MessageId) throw new Error("ses_no_message_id");
  return { id: res.MessageId };
};
export const PROVIDERS: Record<"ses", Deliver> = { ses: sesDeliver };
// send_provider 열은 읽지 않는다(하위 호환으로 열만 남김). 발송은 항상 SES
export async function wsDeliver(_wsId: string): Promise<Deliver> {
  return PROVIDERS.ses;
}

// 테스트 발송: 받은 사람 기록과 크레딧 차감 없이 보낸다. 수신 거부 링크는 눌러도 아무것도 바뀌지 않는 미리보기 주소다
// quiry 공용 주소로 나가므로 그 워크스페이스의 활성 멤버에게만 보낸다. 아닌 주소(형식 오류 포함)가 하나라도 있으면 아무에게도 보내지 않는다
export async function sendTest(wsId: string, id: string, to: string[], L: Locale, deliver?: Deliver): Promise<number> {
  const s = await getSend(wsId, id);
  if (!s) throw new SendError("not_found");
  if (s.import_id) throw new SendError("imported"); // 본문이 없다. 메일을 먼저 보내고 기록하므로 DB 거절로는 늦다
  const ws = await wsOfSend(s);
  if (!ws.send_enabled) throw new SendError("disabled");
  const block = await senderBlock(s);
  if (block) throw new SendError(block);
  // 기본값은 quiry 공용 주소로, 다른 사람을 골랐으면 그 사람 주소로 시험 발송한다
  const shared = !(await pickedSender(s));
  const list = [...new Set(to.map((x) => x.trim().toLowerCase()))];
  // ponytail: PostgREST 응답 상한(1000행)까지만 읽는다. 멤버가 그보다 많아지면 나눠 읽는다
  const rows = must(await db().from("memberships").select("accounts(email)").eq("workspace_id", wsId).eq("status", "active")) as unknown as { accounts: { email: string | null } | null }[];
  const members = new Set(rows.map((r) => r.accounts?.email?.trim().toLowerCase()));
  if (list.some((x) => !members.has(x))) throw new SendError("not_member");
  deliver ??= await wsDeliver(wsId);
  // 치환자는 받는 멤버의 주소로 채운다. 그 주소가 고객이면 그 고객의 추가 필드를 쓰고, 값이 없으면 기본값이나 빈 글이다
  const idents = must(await db().from("contact_identities").select("contact_id,value,verified_at").eq("workspace_id", wsId).eq("kind", "email").in("value", list)) as { contact_id: string; value: string; verified_at: string | null }[];
  const contactOf = new Map(idents.sort((p, q) => Number(!!p.verified_at) - Number(!!q.verified_at)).map((x) => [x.value.toLowerCase(), x.contact_id]));
  const name = t(L, "send.mail.testName");
  const vars = await varsFor(wsId, list.map((email) => ({ contact_id: contactOf.get(email) ?? null, email, name })), mailTexts(s));
  let sent = 0, failed: unknown;
  for (const [i, addr] of list.entries()) {
    const from = fromHeader(ws, shared);
    const { html, text } = previewMail(ws, s, name, L, vars[i]);
    try {
      await deliver({ to: addr, from, subject: `${t(L, "send.mail.testPrefix")} ${fillSubject(withPurpose(s.subject, s.purpose), vars[i], L) || t(L, "send.common.noSubject")}`, html, text, replyTo: replyTo(ws, null), unsubUrl: `${sendBaseUrl()}/u/preview`, tenant: ws.ses_tenant_name });
      sent++;
    } catch (e) { // 한 명이 실패해도 나머지는 계속 보낸다
      const x = e as Error; // 실패 단계 구분: SES 전송
      console.error("send test stage=ses", JSON.stringify({ name: x.name, message: x.message, from, tenant: ws.ses_tenant_name ?? null }));
      failed = e;
    }
  }
  if (!sent && failed) throw failed;
  if (sent) {
    try { await rpc("cmd_send_test_sent", { p_ws: wsId, p_id: id }); } catch (e) { // 실패 단계 구분: 기록 rpc (메일은 이미 나갔다)
      console.error("send test stage=rpc", (e as Error).message);
      throw e;
    }
  }
  return sent;
}

// ---- 보내기 확정 ----
export async function adAvailable(wsId: string): Promise<boolean> {
  const w = must(await db().from("workspaces").select("settings").eq("id", wsId).single()) as { settings: Record<string, unknown> | null };
  return featureAvailable("send.ad", servicesOn(w.settings));
}
export function checksOf(s: Pick<SendRow, "subject" | "blocks">, ws: SendWs): SendCheck[] {
  return preflight(s.subject, s.blocks, ws.sender);
}
type Enqueue = (sendId: string, delaySec: number) => Promise<void>;
export const enqueueDispatch: Enqueue = async (sendId, delaySec) => {
  await rpc("q_send", { p_queue: "jobs", p_msg: { kind: "send.dispatch", send_id: sendId }, p_delay: Math.max(0, Math.ceil(delaySec)) });
};

// ---- 보내기 계획: 광고와 일반의 동의 걸러내기, 야간 처리, 한도(D12, D13) ----
// 이번 달 한도: 운영자가 정한 workspaces.send_month_limit 만 한도다. 없으면 null(한도 없음)이고 크레딧이 유일한 제한이다
export async function monthLimit(wsId: string): Promise<number | null> {
  const r = await db().from("workspaces").select("send_month_limit").eq("id", wsId).maybeSingle();
  const set = r.error ? null : (r.data as { send_month_limit: number | null } | null)?.send_month_limit ?? null;
  return set && set > 0 ? set : null;
}
const KST = 9 * 3600_000;
const nextEight = (at: Date) => { const k = new Date(at.getTime() + KST); k.setUTCHours(8, 0, 0, 0); if (k.getTime() <= at.getTime() + KST) k.setUTCDate(k.getUTCDate() + 1); return new Date(k.getTime() - KST); };
const monthRange = (d: Date) => { const k = new Date(d.getTime() + KST), y = k.getUTCFullYear(), m = k.getUTCMonth(); return [new Date(Date.UTC(y, m, 1) - KST), new Date(Date.UTC(y, m + 1, 1) - KST)]; };
// 이번 달(한국 시각) 보냈거나 보내기로 한 메일 수
export async function monthUsed(wsId: string, d: Date): Promise<number> {
  const [from, to] = monthRange(d);
  const rows = await readAll<{ recipient_count: number }>(() => db().from("sends").select("recipient_count").eq("workspace_id", wsId).is("deleted_at", null).in("status", ["scheduled", "sending", "sent"]).gte("scheduled_at", from.toISOString()).lt("scheduled_at", to.toISOString()), ["id"]);
  return rows.reduce((a, r) => a + (r.recipient_count ?? 0), 0);
}
// 워크스페이스의 첫 광고인가. 책임 확인을 남긴 발송이 없으면 첫 광고다(열이 없는 환경에서도 묻는 쪽으로 기운다)
export async function isFirstAd(wsId: string): Promise<boolean> {
  const r = await db().from("sends").select("id").eq("workspace_id", wsId).not("ad_ack", "is", null).limit(1);
  return r.error ? true : !(r.data ?? []).length;
}
// 발송의 사이트: 고른 보내는 사람의 사이트(sends.widget_id). 비어 있으면 From 이 되는 첫 보내는 사람의 사이트, 그것도 없으면 사이트가 하나일 때 그 사이트
export async function sendSiteId(wsId: string, s: { widget_id?: string | null }): Promise<string | null> {
  if (s.widget_id) return s.widget_id;
  const first = must(await db().from("send_senders").select("id").eq("workspace_id", wsId).order("created_at", { ascending: true }).limit(1)) as { id: string }[];
  if (first[0]) {
    const l = must(await db().from("send_sender_sites").select("widget_id").eq("workspace_id", wsId).eq("sender_id", first[0].id).limit(1)) as { widget_id: string }[];
    if (l[0]) return l[0].widget_id;
  }
  const w = must(await db().from("widgets").select("id").eq("workspace_id", wsId).limit(2)) as { id: string }[];
  return w.length === 1 ? w[0].id : null;
}
export type NightMode = "defer" | "drop";
export type SendPlan = {
  items: Picked[]; matched: number; off: number; bounced: number; ex: ConsentExcluded & { vars: number }; // vars: 치환자 값도 기본값도 없어서 빠진 사람
  night: boolean; nightMissing: number; // 야간 발송이고, 야간 동의가 없어서 이 시각이면 빠질 사람 수
  deferTo: Date | null; at: Date | null; // at: 실제로 보낼 시각(미루면 다음 08:00)
  consentAsk: boolean; promo: string | null; noMarketing: number; // 일반 메일에서 광고 동의가 없는 사람 수
};
const NOON = new Date("2026-01-01T03:00:00Z"); // 낮 시각 기준(야간이 아닌 때)
export async function planSend(wsId: string, s: Pick<SendRow, "purpose" | "subject" | "blocks" | "audience"> & { preheader?: string; widget_id?: string | null }, o: { at: Date | null; night?: NightMode }, ctx?: ConsoleCtx): Promise<SendPlan> {
  const r = await resolveAudience(wsId, s.audience, ctx);
  const purpose = s.purpose ?? "general";
  const now = o.at ?? new Date();
  const night = purpose === "ad" && isNight(now);
  const deferTo = night && o.night === "defer" ? nextEight(now) : null;
  const at = deferTo ?? o.at;
  const consentAsk = purpose === "general" && hasConsentAsk(s.blocks);
  const known = r.items.filter((i) => i.contact_id), fresh = r.items.length - known.length;
  const ids = known.map((i) => i.contact_id as string);
  const siteId = await sendSiteId(wsId, s);
  const f = await consentFilter(wsId, ids, { purpose, at: at ?? new Date(), consentShown: consentAsk, siteId });
  const keep = new Set(f.ids);
  // 아직 고객이 아닌 주소는 동의 기록이 없다: 광고와 동의 요청이 보이는 일반에서는 뺀다
  const dropFresh = purpose === "ad" || consentAsk;
  const kept = r.items.filter((i) => (i.contact_id ? keep.has(i.contact_id) : !dropFresh));
  // 치환자 값도 기본값도 없는 사람은 뺀다(D16). 동의로 빠진 사람은 이미 빠져서 두 번 세지 않는다
  const texts = mailTexts({ subject: s.subject, preheader: s.preheader ?? "", blocks: s.blocks });
  const dv = dropUnfilled(kept, await varsFor(wsId, kept, texts), texts, nameFallback("ko"));
  const items = dv.keep;
  const ex = { ...f.excluded, vars: dv.excluded };
  if (dropFresh) { if (purpose === "ad") ex.marketing += fresh; else ex.consent += fresh; }
  const nightMissing = night ? (await consentFilter(wsId, ids, { purpose, at: now, siteId })).excluded.night : 0;
  const noMarketing = purpose === "general" && !consentAsk ? (await consentFilter(wsId, ids, { purpose: "ad", at: NOON, siteId })).excluded.marketing + fresh : 0;
  return { items, matched: r.matched, off: r.off, bounced: r.bounced, ex, night, nightMissing, deferTo, at, consentAsk, promo: purpose === "general" ? promoWord(s.subject, s.blocks) : null, noMarketing };
}

// at 이 null 이면 지금 보낸다. 받는 사람을 다시 가려 고객으로 남기고, 링크가 켜져 있으면 본문 주소를 quiry 링크로 바꾼다
// opts.night: 야간 광고에서 야간 동의가 없는 사람을 어떻게 할지(기본 빼기). opts.adAck: 첫 광고 책임 확인
export async function confirmSend(wsId: string, actor: SendActor, id: string, at: Date | null, enqueue: Enqueue = enqueueDispatch, ctx?: ConsoleCtx, opts: { night?: NightMode; adAck?: boolean } = {}): Promise<{ recipient_count: number; scheduled_at: string; excluded: { off: number; bounced: number; marketing: number; night: number; consent: number; vars: number } }> {
  const s = await getSend(wsId, id);
  if (!s) throw new SendError("not_found");
  if (s.status !== "draft") throw new SendError("not_draft");
  const ws = await wsOfSend(s);
  if (!ws.send_enabled) throw new SendError("disabled");
  if ((await claimableState(ws)) !== "none") throw new SendError("system_locked"); // 임시 워크스페이스는 계정에 연결하기 전까지 발송과 문자를 막는다
  if (!ws.send_domain) throw new SendError("domain_required");
  const block = await senderBlock(s);
  if (block) throw new SendError(block);
  if ((await sendStatus(wsId))?.blocked) throw new SendError("suspended"); // 정지 중에는 화면과 무관하게 서버가 거절한다
  const miss = checksOf(s, ws);
  // 일반과 광고 중 하나를 꼭 골라야 한다(기본값 없음). 광고는 약관과 동의가 켜져 있어야 한다(send.ad)
  if (!s.purpose) miss.unshift("purpose");
  if (s.purpose === "ad" && !(await adAvailable(wsId))) miss.unshift("purpose");
  if (miss.length) throw new SendError("check", miss);
  if (at && at.getTime() < Date.now() - 60_000) throw new SendError("past");
  const plan = await stage("plan", () => planSend(wsId, s, { at, night: opts.night ?? "drop" }, ctx));
  // 수신 거부가 같은 사이트 항목에 남도록 정해진 사이트를 발송에 저장한다
  // 사이트 하나에 첫 사람이 아닌 사람이 연결돼 있으면 저장하지 않는다: 저장하면 고르지 않은 발송의 보내는 사람이 바뀐다
  if (!s.widget_id) { const site = await sendSiteId(wsId, s); if (site && !(await pickedSender({ ...s, widget_id: site }))) must(await db().from("sends").update({ widget_id: site }).eq("id", id).select("id")); }
  const r = plan;
  at = plan.at;
  if (!r.items.length) throw new SendError("no_recipients");
  const firstAd = s.purpose === "ad" && (await stage("first_ad", () => isFirstAd(wsId)));
  if (firstAd && !opts.adAck) throw new SendError("ad_ack");
  const lim = await stage("limit", () => monthLimit(wsId));
  if (lim !== null && (await stage("limit", () => monthUsed(wsId, at ?? new Date()))) + r.items.length > lim) throw new SendError("limit");
  // 크레딧 사전 차단: 받는 사람 수만큼 모자라면 시작하지 않는다(일부만 보내지 않는다). 판정은 DB 의 credit_short 한 곳이다.
  if (Number(await stage("credit", () => rpc<number>("credit_short", { p_ws: wsId, p_meter: "send_mail", p_qty: r.items.length }))) > 0) throw new SendError("credit_short");
  const fresh = r.items.filter((i) => !i.contact_id);
  if (fresh.length) {
    const ens = await stage("contacts", () => rpc<{ email: string; contact_id: string }[]>("cmd_send_contacts_ensure", { p_ws: wsId, p_actor: actorJson(actor), p_items: fresh.map((i) => ({ email: i.email, name: i.name })) }));
    const m = new Map(ens.map((e) => [e.email.toLowerCase(), e.contact_id]));
    for (const i of fresh) i.contact_id = m.get(i.email.toLowerCase()) ?? null;
  }
  const links: Record<string, { hash: string; link_id: string }> = {};
  if (ws.link_enabled) {
    for (const url of linkUrls(s.blocks)) {
      const l = await stage("link", () => createLink(wsId, actor.type === "system" ? { type: "system" } : actor, { name: `${t("ko", "send.link.namePrefix")} ${s.subject}`.slice(0, 200), target_url: url, params: [["utm_source", "quiry-send"], ["utm_medium", "email"], ["utm_campaign", s.id.slice(0, 8)]] }));
      links[url] = { hash: l.hash, link_id: l.id };
    }
  }
  const excluded = { off: r.off, bounced: r.bounced, ...r.ex };
  const items = r.items.map((i) => ({ id: randomId(20), contact_id: i.contact_id, email: i.email, name: i.name }));
  const res = await stage("schedule", () => rpc<{ recipient_count: number; scheduled_at: string }>("cmd_send_schedule", {
    p_ws: wsId, p_actor: actorJson(actor), p_id: id, p_at: at ? at.toISOString() : null, p_items: items, p_excluded: excluded, p_links: links,
  }));
  if (firstAd) await rpc("cmd_send_ad_ack", { p_ws: wsId, p_actor: actorJson(actor), p_id: id }).catch((e) => console.error("send ad_ack", (e as Error).message));
  await stage("enqueue", () => enqueue(id, at ? (at.getTime() - Date.now()) / 1000 : 0)); // 이 시점에 이미 scheduled 이므로 로그의 단계로 구분한다
  return { ...res, excluded };
}
// 작성 화면의 보내는 사람 선택지. site 는 고르면 sends.widget_id 에 저장할 값(첫 사람은 기본값이라 null), own 은 실제 발송에 쓰는 이름과 꼬리말이다(send_senders 행이 없는 옛 항목은 null).
// ponytail: 사이트로 저장해서 연결이 풀린 사람은 고를 수 없고, 사이트를 여러 개 연결한 사람은 첫 사이트 기준으로 동의를 거른다. 필요해지면 sends 에 sender_id 를 둔다
export async function senderChoices<R extends { id: string; sites: string[] }>(wsId: string, rows: R[], widgetId: string | null): Promise<{ row: R; site: string | null; on: boolean; own: Sender | null }[]> {
  const list = rows.filter((x, i) => i === 0 || x.sites.length);
  const chosen = list.find((x) => widgetId && x.sites.includes(widgetId)) ?? list[0];
  return Promise.all(list.map(async (x, i) => {
    const site = widgetId && x.sites.includes(widgetId) ? widgetId : i ? x.sites[0] : null;
    return { row: x, site, on: x === chosen, own: x.id !== "legacy" ? (await wsOfSend({ workspace_id: wsId, group_kind: null, widget_id: site })).sender : null };
  }));
}
// 예상 못한 예외는 어느 단계에서 났는지 메시지 앞에 붙여 로그에서 구분한다(SendError 는 코드가 이미 단계를 말한다)
async function stage<T>(name: string, f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof SendError) throw e; throw new Error(`confirm.${name}: ${(e as Error).message}`, { cause: e }); }
}
// 예약 취소. 일반 발송은 임시 저장으로 돌아가고, 약관 변경 고지(change)는 지워지면서 그 판이 고지 없음으로 돌아간다.
// 재확인과 처리 결과 통지는 받는 사람이 계속 쌓이는 묶음이라 손으로 취소하지 않는다
export async function cancelSend(wsId: string, actor: SendActor, id: string, reason = "operator") {
  const s = await getSend(wsId, id);
  if (s?.group_kind && s.group_kind !== "change") throw new SendError("invalid");
  const r = await db().rpc("cmd_send_cancel", { p_ws: wsId, p_actor: actorJson(actor), p_id: id, p_reason: reason });
  if (r.error) throw mapRpc(r.error);
}

// ---- 보내기 작업(큐 job send.dispatch) ----
const BUDGET_MS = 40_000;
type RecRow = { id: string; contact_id: string | null; email: string; name: string | null; attempts: number; subject: string | null; blocks: Block[] | null };
// 그룹 발송은 받는 사람마다 제목과 본문이 다를 수 있다. 개별 값이 없으면 발송 한 건의 값을 쓴다
const mailOf = (s: SendRow, r: RecRow): SendRow => ({ ...s, subject: r.subject ?? s.subject, blocks: r.blocks ?? s.blocks });
// 그룹 발송(약관 메일)은 그 사이트에 연결한 보내는 사람과 사이트의 주소 설정으로 나간다. 일반 발송과 광고 발송은 ws 그대로다.
// 사이트가 있으면 세 메일 모두 withNoticeFrom 을 거친다: 맨 위 그림은 늘 덮고, 보내는 사람 값은 연결했거나 남의 값일 때만 덮는다
export async function wsOfSend(s: Pick<SendRow, "workspace_id" | "group_kind" | "widget_id">): Promise<SendWs> {
  const ws = await loadSendWs(s.workspace_id);
  if (!s.group_kind) {
    const p = await pickedSender(s);
    if (!p) {
      const block = await senderBlock(s);
      if (block === "sender_required") return ws; // 첫 사람의 값이 남의 값인 사이트다. 발송은 거절된다
      const own = await withFirstSender(ws);
      return block ? noFrom(own) : own;
    }
    // 빈 칸을 채우는 기준(남의 값은 쓰지 않는다)은 약관 메일과 같다
    const n = await noticeFromSite(s.workspace_id, s.widget_id!);
    return { ...ws, send_domain: p.domain, send_from_local: p.local, sender: { ...n.footer, reply_to: n.replyTo ?? undefined } };
  }
  const f = await noticeFromSite(s.workspace_id, s.widget_id ?? null);
  if (s.widget_id) return withNoticeFrom(ws, f);
  return f.term ? withTermFrom(ws) : f.domain ? ws : noFrom(ws);
}
// 일반, 광고 발송의 첫 보내는 사람: 자기 칸을 먼저 쓰고 비운 칸만 워크스페이스 공통 값을 쓴다. 보내는 사람이 없으면 공통 값 그대로다
async function withFirstSender(ws: SendWs): Promise<SendWs> {
  const x = (must(await db().from("send_senders").select("*").eq("workspace_id", ws.id).order("created_at", { ascending: true }).limit(1)) as { name: string; reply_to?: string | null; company?: string | null; address?: string | null; contact?: string | null }[])[0];
  if (!x) return ws;
  const c = ws.sender;
  return { ...ws, sender: { ...c, from_name: x.name || c.from_name, reply_to: x.reply_to || c.reply_to, company: x.company || c.company, address: x.address || c.address, contact: x.contact || c.contact } };
}
// 약관 항목 화면의 처리 결과, 재확인 미리보기: 실제 발송과 같은 ws 로 From 을, 같은 names 로 제목과 표를 만든다. 보낼 주소가 없으면 address 는 null
export async function groupFrom(wsId: string, widgetId: string | null, kind: GroupKind): Promise<{ name: string; address: string | null; sender: Sender; names: NoticeNames }> {
  const [ws, { names }] = await Promise.all([wsOfSend({ workspace_id: wsId, group_kind: kind, widget_id: widgetId }), noticeFromSite(wsId, widgetId)]);
  return { name: fromName(ws), address: ws.send_domain ? fromAddr(ws) : null, sender: ws.sender, names };
}
// noreply@term.quiry.me 로 보내기 전의 tenant 연결. 시험에서는 termTenant.ensure 를 바꿔 끼운다
export const termTenant = { ensure: async (wsId: string): Promise<string> => (await import("./ses-tenant")).ensureTermTenant(wsId) };
// ponytail: 실패하면 고정 간격으로 다시 부른다. 실패 중에 받는 사람이 더해질 때마다 재시도 작업이 하나씩 늘어난다. 잦아지면 발송마다 한 건으로 묶는다
export const TERM_RETRY_SEC = 600;
// 받는 사람 한 명에게 가는 메일 그대로(콘솔의 내용 보기). recipientId 를 비우면 첫 사람이다. 수신 거부 주소만 미리보기용으로 바꾼다
export type RecipientMail = { to: string; name: string | null; from: string | null; subject: string; html: string };
export async function recipientMail(wsId: string, sendId: string, recipientId?: string): Promise<RecipientMail | null> {
  const s = await getSend(wsId, sendId);
  if (!s || s.import_id) return null;
  let q = db().from("send_recipients").select("id,contact_id,email,name,attempts,subject,blocks").eq("send_id", sendId);
  if (recipientId) q = q.eq("id", recipientId);
  const r = (must(await q.order("email").limit(1)) as RecRow[])[0];
  if (!r) return null;
  const m = mailOf(s, r), ws = await wsOfSend(s), L: Locale = "ko";
  const [vars] = await varsFor(wsId, [r], mailTexts(m));
  const map = Object.fromEntries(Object.entries(s.links ?? {}).map(([u, l]) => [u, shortUrl(l.hash)]));
  const { html } = renderFor(ws, m, { name: r.name, unsubUrl: `${sendBaseUrl()}/u/preview`, vars }, map, L);
  let from: string | null = null;
  try { from = `${fromName(ws)} <${fromAddr(ws)}>`.trim(); } catch { /* 보내는 도메인이 아직 없으면 From 을 만들 수 없다 */ }
  return { to: r.email, name: r.name, from, subject: fillSubject(withPurpose(m.subject, s.purpose), vars, L), html };
}
export async function dispatchSend(id: string, deliver?: Deliver, enqueue: Enqueue = enqueueDispatch, now: () => number = Date.now): Promise<"idle" | "waiting" | "more" | "done"> {
  const started = now();
  // 발송 일시중지 워크스페이스: 발송 행을 건드리지 않고 큐에 남겨 둔다
  const pre = must(await db().from("sends").select("workspace_id,group_kind,widget_id,status,scheduled_at").eq("id", id).maybeSingle()) as Pick<SendRow, "workspace_id" | "group_kind" | "widget_id" | "status" | "scheduled_at"> | null;
  let termWs: SendWs | null = null;
  if (pre) {
    const p = must(await db().from("workspaces").select("send_paused,send_pause_reason").eq("id", pre.workspace_id).maybeSingle()) as { send_paused: boolean | null; send_pause_reason?: string | null } | null;
    if (p?.send_paused) {
      // 도메인 인증이 풀려 멈춘 동안에도 term 주소로 나가는 약관 메일은 보낸다(send-domains.ts 의 PAUSE_REASON). SES 정지와 위반 정지는 막는다
      if (p.send_pause_reason !== "domain_unverified" || !pre.group_kind) return "waiting";
      termWs = await wsOfSend(pre);
      if (!termWs.viaTerm) return "waiting";
    }
    // 크레딧이 모자라면 예약 발송은 그 시각에 멈춤 상태로 둔다(행은 그대로). 크레딧이 채워져 workspace.credits_unlocked 가 오면 send-resume 이 다시 넣는다
    const q = await db().from("send_recipients").select("id", { count: "exact", head: true }).eq("send_id", id).eq("status", "queued");
    if ((q.count ?? 0) > 0 && Number(await rpc<number>("credit_short", { p_ws: pre.workspace_id, p_meter: "send_mail", p_qty: 1 })) > 0) return "waiting";
    // 위반 정지는 열린 정지 기록이 있는 동안 막는다(SES 쪽 재개가 send_paused 를 풀어도 풀리지 않는다)
    if (must(await db().from("send_suspensions").select("id").eq("workspace_id", pre.workspace_id).is("released_at", null).maybeSingle())) return "waiting";
  }
  // 예약한 뒤에 보내는 사람이 없어진 발송: 예약 시각에 임시 저장으로 돌리고 이유를 send.canceled 이벤트에 남긴다. 이미 보내는 중이면 아래에서 남은 사람을 건너뛴다
  const blocked = pre ? await senderBlock(pre) : null;
  if (blocked) console.error(`send ${blocked}`, JSON.stringify({ send: id, ws: pre!.workspace_id }));
  if (blocked && pre!.status === "scheduled" && pre!.scheduled_at && Date.parse(pre!.scheduled_at) <= now()) {
    await cancelSend(pre!.workspace_id, { type: "system" }, id, blocked);
    return "idle";
  }
  const begun = await rpc<boolean>("cmd_send_begin", { p_id: id });
  const sr = must(await db().from("sends").select(COLS).eq("id", id).maybeSingle()) as SendRow | null;
  if (!sr) return "idle";
  if (!begun) {
    // 예약 시각 전이면 남은 만큼 뒤로 다시 부른다(센드를 끈 워크스페이스는 부르지 않는다)
    if (sr.status === "scheduled" && sr.scheduled_at && (await sendEnabled(sr.workspace_id))) {
      const wait = (Date.parse(sr.scheduled_at) - now()) / 1000;
      if (wait > 0) { await enqueue(id, wait); return "waiting"; }
    }
    return "idle";
  }
  const ws = termWs ?? (await wsOfSend(sr));
  let tenant = ws.ses_tenant_name;
  if (ws.viaTerm) {
    // 연결에 실패하면 받는 사람은 queued 로 두고 새 작업을 뒤로 넣는다. 예외를 던지면 작업 큐가 5번 뒤에 보관해 버린다
    try { tenant = await termTenant.ensure(sr.workspace_id); }
    catch (e) {
      console.error("send term tenant", JSON.stringify({ send: id, ws: sr.workspace_id, name: (e as Error).name, message: (e as Error).message }));
      await enqueue(id, TERM_RETRY_SEC);
      return "more";
    }
  }
  deliver ??= await wsDeliver(sr.workspace_id);
  const evenOff = await sendsDespiteMailOff(sr);
  const L: Locale = "ko";
  const map = Object.fromEntries(Object.entries(sr.links ?? {}).map(([u, l]) => [u, shortUrl(l.hash)]));
  let carry = false, cleared = false, unknown = FALLBACK_BATCH;
  while (now() - started < BUDGET_MS) {
    // 하루 한도: 남은 양(시스템 메일 몫 제외)만큼만 보내고 나머지는 queued 로 남겨 이월한다
    const bl = await bulkLeft(now());
    const avail = bl ?? unknown;
    if (avail <= 0) { carry = true; break; }
    const rows = must(await db().from("send_recipients").select("id,contact_id,email,name,attempts,subject,blocks").eq("send_id", id).eq("status", "queued").or(`retry_at.is.null,retry_at.lte.${new Date(now()).toISOString()}`).order("id").limit(Math.min(10, avail))) as RecRow[];
    if (!rows.length) break;
    if (bl === null) unknown -= rows.length; else quotaSpent(rows.length);
    if (sr.carried_at && !carry && !cleared) { cleared = true; await rpc("cmd_send_carry", { p_id: id, p_on: false }); }
    // 보내기 직전에 한 번 더: 그 사이 수신 거부했거나 반송된 사람은 보내지 않는다
    const cids = rows.map((r) => r.contact_id).filter((x): x is string => !!x);
    const cur = cids.length ? await loadContacts(sr.workspace_id, cids) : { contacts: [], idents: [] };
    const vs = await varsFor(sr.workspace_id, rows.map((r) => ({ ...r, name: cur.contacts.find((x) => x.id === r.contact_id)?.name ?? r.name })), rows.flatMap((r) => mailTexts(mailOf(sr, r))));
    await Promise.all(rows.map(async (r, k) => {
      if (!(await rpc<boolean>("cmd_send_claim", { p_recipient: r.id }))) return;
      if (blocked) { await rpc("cmd_send_mark", { p_recipient: r.id, p_status: "skipped", p_provider: null, p_error: blocked }); return; }
      const c = cur.contacts.find((x) => x.id === r.contact_id);
      const ident = cur.idents.find((x) => x.contact_id === r.contact_id && x.value.toLowerCase() === r.email.toLowerCase());
      const off = !!c?.send_mail_off_at && !evenOff;
      if (off || ident?.bounced_at) { await rpc("cmd_send_mark", { p_recipient: r.id, p_status: "skipped", p_provider: null, p_error: off ? "off" : "bounced" }); return; }
      await creditHold(sr.workspace_id, r.id);
      try {
        const unsubUrl = `${sendBaseUrl()}/u/${r.id}`;
        const { html, text } = renderFor(ws, mailOf(sr, r), { name: c?.name ?? r.name, unsubUrl, vars: vs[k] }, map, L);
        const out = await deliver({ to: r.email, from: fromHeader(ws), subject: fillSubject(withPurpose(mailOf(sr, r).subject, sr.purpose), vs[k], L), html, text, replyTo: replyTo(ws, r.id), unsubUrl, tenant });
        await rpc("cmd_send_mark", { p_recipient: r.id, p_status: "sent", p_provider: out.id, p_error: null });
      } catch (e) {
        await settleError({ ...r, ws: sr.workspace_id }, e);
      }
    }));
  }
  const left = await db().from("send_recipients").select("id", { count: "exact", head: true }).eq("send_id", id).in("status", ["queued"]);
  if ((left.count ?? 0) > 0) {
    if (carry) { if (!sr.carried_at) await rpc("cmd_send_carry", { p_id: id, p_on: true }); await enqueue(id, CARRY_DELAY_SEC); return "more"; }
    // 남은 사람이 모두 백오프 중이면 가장 이른 재시도 시각까지 기다렸다 부른다
    const due = must(await db().from("send_recipients").select("retry_at").eq("send_id", id).eq("status", "queued").or(`retry_at.is.null,retry_at.lte.${new Date(now()).toISOString()}`).limit(1)) as unknown[];
    let delay = 1;
    if (!due.length) {
      const nx = must(await db().from("send_recipients").select("retry_at").eq("send_id", id).eq("status", "queued").order("retry_at").limit(1)) as { retry_at: string }[];
      delay = Math.max(1, Math.ceil((Date.parse(nx[0].retry_at) - now()) / 1000));
    }
    await enqueue(id, delay); return "more";
  }
  await rpc("cmd_send_finish", { p_id: id });
  return "done";
}
const fillSubject = (s: string, v: Vars, L: Locale) => fillVarsText(s, v, nameFallback(L));

// ---- 결과 ----
// 가져온 발송은 받는 사람 기록이 없다. 0 으로 세지 않고 send 의 imported_* 를 읽게 한다
export type ImportedReport = { imported: true; send: SendRow };
export type Report = {
  imported?: false; send: SendRow; sent: number; bounced: number; opened: number; clicked: number; replied: number; unsub: number; failed: number;
  hours: number[]; // 보낸 뒤 48시간 시간별 열람
  links: { url: string; short: string | null; link_id: string | null; recipients: number; clicks: number }[];
  replies: { recipient_id: string; name: string | null; email: string; conversation_id: string | null; preview: string }[];
};
export async function reportOf(wsId: string, id: string): Promise<Report | ImportedReport | null> {
  const send = await getSend(wsId, id);
  if (!send) return null;
  if (send.import_id) return { imported: true, send };
  const base = () => db().from("send_recipients").select("id", { count: "exact", head: true }).eq("send_id", id);
  const [sent, bounced, opened, clicked, replied, unsub, failed] = await Promise.all([
    base().eq("status", "sent"), base().not("bounced_at", "is", null), base().not("opened_at", "is", null), base().not("clicked_at", "is", null),
    base().not("replied_at", "is", null), base().not("unsub_at", "is", null), base().eq("status", "failed"),
  ]);
  const opens = await readAll<{ opened_at: string }>(() => db().from("send_recipients").select("opened_at").eq("send_id", id).not("opened_at", "is", null), ["id"]);
  const t0 = send.sent_at ?? send.started_at ?? send.scheduled_at;
  const hours = new Array(48).fill(0) as number[];
  if (t0) for (const o of opens) { const h = Math.floor((Date.parse(o.opened_at) - Date.parse(t0)) / 3600_000); if (h >= 0 && h < 48) hours[h]++; }
  const clicks = await readAll<{ url: string; recipient_id: string }>(() => db().from("send_clicks").select("url,recipient_id").eq("send_id", id), ["id"]);
  const per = new Map<string, Set<string>>();
  for (const c of clicks) per.set(c.url, (per.get(c.url) ?? new Set()).add(c.recipient_id));
  const shortOf = new Map(Object.entries(send.links ?? {}).map(([u, l]) => [shortUrl(l.hash), u]));
  const idOf = new Map(Object.entries(send.links ?? {}).map(([u, l]) => [shortUrl(l.hash), l.link_id]));
  const linkRows = [...per.entries()].map(([url, set]) => ({ url: shortOf.get(url) ?? url, short: shortOf.has(url) ? url : null, link_id: idOf.get(url) ?? null, recipients: set.size, clicks: 0 }));
  // quiry 짧은 링크 클릭 로그(link_clicks). SES 가 이미 준 링크는 중복해 세지 않는다. 봇은 뺀다
  const lids = Object.entries(send.links ?? {}).filter(([u, l]) => !per.has(u) && !per.has(shortUrl(l.hash)));
  const since = send.sent_at ?? send.started_at;
  if (lids.length && since) {
    const lc = await readAll<{ link_id: string; contact_id: string | null; device: string | null }>(() => db().from("link_clicks").select("link_id,contact_id,device").in("link_id", lids.map(([, l]) => l.link_id)).gte("at", since), ["id"]);
    for (const [u, l] of lids) {
      const mine = lc.filter((c) => c.link_id === l.link_id && c.device !== "bot");
      if (!mine.length) continue;
      const people = new Set(mine.map((c) => c.contact_id).filter((x): x is string => !!x));
      linkRows.push({ url: u, short: shortUrl(l.hash), link_id: l.link_id, recipients: people.size, clicks: mine.length });
    }
  }
  linkRows.sort((a, b) => b.recipients - a.recipients || b.clicks - a.clicks);
  const logClicks = linkRows.reduce((a, l) => a + (l.recipients || l.clicks), 0);
  const rep = must(await db().from("send_recipients").select("id,name,email,conversation_id,replied_at").eq("send_id", id).not("replied_at", "is", null).order("replied_at", { ascending: false }).limit(20)) as { id: string; name: string | null; email: string; conversation_id: string | null }[];
  const convs = rep.map((r) => r.conversation_id).filter((x): x is string => !!x);
  const pre = convs.length ? (must(await db().from("conversations").select("id,last_message_preview").eq("workspace_id", wsId).in("id", convs)) as { id: string; last_message_preview: string | null }[]) : [];
  return {
    send, sent: sent.count ?? 0, bounced: bounced.count ?? 0, opened: opened.count ?? 0, clicked: clicked.count || logClicks, replied: replied.count ?? 0, unsub: unsub.count ?? 0, failed: failed.count ?? 0,
    hours, links: linkRows,
    replies: rep.map((r) => ({ recipient_id: r.id, name: r.name, email: r.email, conversation_id: r.conversation_id, preview: pre.find((p) => p.id === r.conversation_id)?.last_message_preview ?? "" })),
  };
}

export type RecipientRow = { id: string; contact_id: string | null; email: string; name: string | null; status: string; opened_at: string | null; clicked_at: string | null; replied_at: string | null; bounced_at: string | null; unsub_at: string | null; sent_at: string | null; conversation_id: string | null; links: string[] };
export async function listRecipients(wsId: string, id: string, f: { q?: string; state?: "all" | "opened" | "sent" | "bounced"; page?: number; per?: number } = {}): Promise<{ rows: RecipientRow[]; total: number }> {
  if (!(await getSend(wsId, id))) return { rows: [], total: 0 };
  const per = f.per ?? 50, page = Math.max(1, f.page ?? 1);
  let q = db().from("send_recipients").select("id,contact_id,email,name,status,opened_at,clicked_at,replied_at,bounced_at,unsub_at,sent_at,conversation_id", { count: "exact" }).eq("send_id", id);
  const s = (f.q ?? "").trim().replace(/[%,()]/g, "").slice(0, 100);
  if (s) q = q.or(`email.ilike.%${s}%,name.ilike.%${s}%`);
  if (f.state === "opened") q = q.not("opened_at", "is", null);
  else if (f.state === "bounced") q = q.not("bounced_at", "is", null);
  else if (f.state === "sent") q = q.is("opened_at", null).is("bounced_at", null).eq("status", "sent");
  const r = await q.order("email").range((page - 1) * per, page * per - 1);
  const rows = must(r) as Omit<RecipientRow, "links">[];
  const ids = rows.map((x) => x.id);
  const cl = ids.length ? (must(await db().from("send_clicks").select("recipient_id,url").eq("send_id", id).in("recipient_id", ids)) as { recipient_id: string; url: string }[]) : [];
  return { rows: rows.map((x) => ({ ...x, links: [...new Set(cl.filter((c) => c.recipient_id === x.id).map((c) => c.url))] })), total: r.count ?? 0 };
}

// ---- 수신 거부 페이지(로그인 없음) ----
export type UnsubInfo = { workspace: string; email: string; off: boolean; offAt: string | null; sender: Sender } | null;
export async function recipientInfo(token: string): Promise<UnsubInfo> {
  if (!/^[A-Za-z0-9]{16,24}$/.test(token)) return null;
  const r = must(await db().from("send_recipients").select("workspace_id,send_id,email,unsub_at,contact_id").eq("id", token).maybeSingle()) as { workspace_id: string; send_id: string; email: string; unsub_at: string | null; contact_id: string | null } | null;
  if (!r) return null;
  // 약관 메일이 남의 값을 덮고 나갔으면 이 화면도 발송과 같은 ws 를 쓴다. 그 밖은 워크스페이스 공통 값 그대로다
  const s = must(await db().from("sends").select("group_kind,widget_id").eq("workspace_id", r.workspace_id).eq("id", r.send_id).maybeSingle()) as Pick<SendRow, "group_kind" | "widget_id"> | null;
  const foreign = !!s?.group_kind && !!s.widget_id && (await noticeFromSite(r.workspace_id, s.widget_id)).foreign;
  const ws = s && (!s.group_kind || foreign) ? await wsOfSend({ ...s, workspace_id: r.workspace_id }) : await loadSendWs(r.workspace_id);
  let off = !!r.unsub_at; let offAt = r.unsub_at;
  if (r.contact_id) {
    const c = must(await db().from("contacts").select("send_mail_off_at").eq("id", r.contact_id).maybeSingle()) as { send_mail_off_at: string | null } | null;
    off = !!c?.send_mail_off_at; offAt = c?.send_mail_off_at ?? null;
  }
  return { workspace: ws.sender.from_name || ws.name, email: r.email, off, offAt, sender: ws.sender };
}
export async function unsubscribe(token: string, off: boolean): Promise<boolean> {
  if (!/^[A-Za-z0-9]{16,24}$/.test(token)) return false;
  const r = await db().rpc("cmd_send_unsub", { p_recipient: token, p_off: off, p_meta: await consentEvidence() });
  return !r.error;
}

// ---- 위반 정지와 한도 상태(cmd_send_status 한곳에서 읽는다) ----
export type SendStatus = { state: "ok" | "violation" | "ses" | "domain" | "limit_100" | "warning" | "limit_80"; flags: string[]; blocked: boolean; reason: "complaints" | "rate" | null; complaints: number; sent_30d: number; suspended_at: string | null; limit: number | null; used: number | null; review: boolean };
export const sendStatus = (wsId: string) => rpc<SendStatus | null>("cmd_send_status", { p_ws: wsId });
// 목록 위 알림에 필요한 값: 상태, 남은 예약, 풀린 도메인 이름(ponytail: 목록을 열 때마다 조회. 느려지면 상태에 묶어 캐시)
export type StatusNotice = { st: SendStatus; sched: number; people: number; domain: string | null };
export async function statusNotice(wsId: string): Promise<StatusNotice | null> {
  const st = await sendStatus(wsId);
  if (!st || st.state === "ok") return null;
  const q = await db().from("sends").select("recipient_count").eq("workspace_id", wsId).eq("status", "scheduled").is("deleted_at", null);
  const rows = ((q.data ?? []) as { recipient_count: number }[]);
  let domain: string | null = null;
  if (st.state === "domain") {
    const w = await db().from("workspaces").select("send_domain_id,send_from_local,workspace_app_packs(pack)").eq("id", wsId).maybeSingle();
    const r = w.data as { send_domain_id: string | null; send_from_local: string | null } | null;
    domain = (await sendFromOf(wsId, r?.send_domain_id ?? null, r?.send_from_local ?? null)).domain;
    // 문제가 난 도메인 이름을 보여줘야 하니 verified 가 아니어도 보내는 사람의 첫 도메인 이름을 쓴다
    if (!domain) {
      const s0 = (await db().from("send_senders").select("domain_id").eq("workspace_id", wsId).order("created_at", { ascending: true }).limit(1)).data as { domain_id: string }[] | null;
      const id = s0?.[0]?.domain_id ?? r?.send_domain_id;
      if (id) domain = ((await db().from("send_mail_domains").select("domain").eq("id", id).maybeSingle()).data as { domain: string } | null)?.domain ?? null;
    }
  }
  return { st, sched: rows.length, people: rows.reduce((a, r) => a + (r.recipient_count || 0), 0), domain };
}
// 운영자 해제: 정지가 있었으면 true
export const releaseSuspension = (wsId: string, actor: SendActor) => rpc<boolean>("cmd_send_violation_release", { p_ws: wsId, p_actor: actorJson(actor) });

// ---- SES 웹훅이 부르는 반응 기록 ----
export async function trackMail(providerId: string, kind: "delivered" | "opened" | "clicked" | "bounced" | "complained", at: Date, url?: string) {
  await rpc("cmd_send_track", { p_provider: providerId, p_kind: kind, p_at: at.toISOString(), p_url: url ?? null });
  if (kind === "bounced") {
    const r = await db().from("send_recipients").select("id,workspace_id").eq("provider_id", providerId).maybeSingle();
    const d = r.data as { id: string; workspace_id: string } | null;
    if (d) await creditRelease(d.workspace_id, d.id);
  }
}

// ---- 목록 머리의 숫자 ----
const kstMonthStart = () => { const k = new Date(Date.now() + 9 * 3600_000); return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), 1) - 9 * 3600_000).toISOString(); };
// 평균과 이번 달 수는 실제로 보낸 발송만 센다(가져온 발송 제외). 실제로 보낸 것이 없으면 모두 null("-")이다
export async function listStats(wsId: string) {
  const [r, sends] = await Promise.all([
    db().from("send_recipients").select("id", { count: "exact", head: true }).eq("workspace_id", wsId).eq("status", "sent").gte("sent_at", kstMonthStart()),
    // ponytail: 늦게 보낸 20개에서 받은 사람이 있는 3개를 고른다. 20개가 모두 전량 실패면 "-" 가 된다
    db().from("sends").select("id").eq("workspace_id", wsId).eq("status", "sent").is("import_id", null).is("deleted_at", null).order("sent_at", { ascending: false }).limit(20),
  ]);
  const stats = await Promise.all((must(sends) as { id: string }[]).map((s) => counts(s.id)));
  const last = stats.filter((s) => s.sent > 0).slice(0, 3);
  const avg = (f: (s: (typeof stats)[number]) => number) => (last.length ? Math.round((last.reduce((a, s) => a + f(s) / s.sent, 0) / last.length) * 100) : null);
  return { month: last.length || r.count ? (r.count ?? 0) : null, open: avg((s) => s.opened), click: avg((s) => s.clicked) };
}

// ---- 고객 상세의 발송 받기 값 ----
export type SendPrefs = { mail: { off: boolean; at: string | null; via: string | null }; sms: { off: boolean; at: string | null; via: string | null } };
export async function contactSendPrefs(wsId: string, contactId: string): Promise<SendPrefs> {
  const c = must(await db().from("contacts").select("send_mail_off_at,send_mail_off_via,send_sms_off_at,send_sms_off_via").eq("workspace_id", wsId).eq("id", contactId).maybeSingle()) as
    { send_mail_off_at: string | null; send_mail_off_via: string | null; send_sms_off_at: string | null; send_sms_off_via: string | null } | null;
  return { mail: { off: !!c?.send_mail_off_at, at: c?.send_mail_off_at ?? null, via: c?.send_mail_off_via ?? null }, sms: { off: !!c?.send_sms_off_at, at: c?.send_sms_off_at ?? null, via: c?.send_sms_off_via ?? null } };
}

// ---- SES tenant 정지와 재개(SNS 웹훅이 부른다) ----
export async function setTenantPause(k: { name?: string; id?: string; arn?: string }, paused: boolean, reason: string, at: Date): Promise<number> {
  const col = k.id ? ["ses_tenant_id", k.id] : k.arn ? ["ses_tenant_arn", k.arn] : k.name ? ["ses_tenant_name", k.name] : null;
  if (!col) return 0;
  const patch = paused ? { send_paused: true, send_pause_reason: reason.slice(0, 200), send_pause_at: at.toISOString() } : { send_paused: false, send_pause_reason: null, send_pause_at: null };
  return (must(await db().from("workspaces").update(patch).eq(col[0], col[1]).select("id")) as unknown[]).length;
}

// ---- 그룹 발송: 받는 사람마다 내용이 다른 안내를 종류와 기간 단위로 한 발송에 쌓는다(규칙은 docs/send.md) ----
// 묶음 기간 키. result: ISO 주(한국 시각), reconfirm: 월, change: 배포 한 건의 id(호출자가 준다)
// widgetId 가 있으면 result, reconfirm 은 사이트별로 나눈다(`<기간>:<사이트 id>`, 80자 안). 없으면 예전 키 그대로다
export function groupKey(kind: GroupKind, at: Date, deployId?: string, widgetId?: string | null): string {
  if (kind === "change") { if (!deployId?.trim()) throw new SendError("invalid"); return deployId.trim().slice(0, 80); }
  const base = periodKey(kind, at);
  return widgetId ? `${base}:${widgetId}`.slice(0, 80) : base;
}
function periodKey(kind: GroupKind, at: Date): string {
  const d = new Date(at.getTime() + KST);
  if (kind === "reconfirm") return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7)); // 그 주의 목요일이 속한 해가 ISO 연도
  const y = day.getUTCFullYear(), w = Math.ceil(((day.getTime() - Date.UTC(y, 0, 1)) / 86400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, "0")}`;
}
export type GroupItem = { id?: string; contact_id: string | null; email: string; name?: string | null; subject?: string; blocks?: unknown; text_id?: string | null };
export async function addGroupRecipients(wsId: string, actor: SendActor, input: { kind: GroupKind; subject: string; items: GroupItem[]; deployId?: string; at?: Date; sendAt?: Date; widgetId?: string | null }, enqueue: Enqueue = enqueueDispatch): Promise<{ send_id: string; created: boolean; added: number }> {
  const key = groupKey(input.kind, input.at ?? new Date(), input.deployId, input.widgetId);
  const items = input.items.filter((i) => i.email?.trim()).map((i) => ({ id: i.id ?? randomId(20), contact_id: i.contact_id, email: i.email.trim(), name: i.name ?? null, subject: i.subject ? clip(i.subject, 200) : null, blocks: i.blocks === undefined ? null : cleanBlocks(i.blocks) }));
  if (!items.length) throw new SendError("no_recipients");
  const r = await rpc<{ send_id: string; created: boolean; added: number }>("cmd_send_group_add", { p_ws: wsId, p_actor: actorJson(actor), p_kind: input.kind, p_key: key, p_subject: clip(input.subject, 200), p_items: items, p_at: input.sendAt?.toISOString() ?? null });
  if (input.widgetId) must(await db().from("sends").update({ widget_id: input.widgetId }).eq("id", r.send_id).is("widget_id", null).select("id")); // 실제 발송 때 이 사이트의 보내는 사람을 쓴다(change)
  await enqueue(r.send_id, input.sendAt ? Math.max(0, (input.sendAt.getTime() - Date.now()) / 1000) : 0);
  return r;
}
// 메일을 끈 고객에게도 가야 하는 법정 안내인가: 처리 결과 통지와, 광고 수신 동의가 아닌 약관 항목의 변경 고지.
// 일반과 광고 발송, 2년 재확인, 광고 수신 동의 항목의 변경 고지는 메일 끄기를 따른다. 반송 주소는 어느 경우에도 뺀다
const itemIsLegal = async (wsId: string, itemId: string): Promise<boolean> => {
  const i = must(await db().from("consent_items").select("template_key").eq("workspace_id", wsId).eq("id", itemId).maybeSingle()) as { template_key: string | null } | null;
  return !!i && !AD_ITEM_KEYS.includes(i.template_key ?? "");
};
export async function sendsDespiteMailOff(s: { workspace_id: string; group_kind: GroupKind | null; group_key: string | null }): Promise<boolean> {
  if (s.group_kind === "result") return true;
  if (s.group_kind !== "change" || !/^[0-9a-f-]{36}$/i.test(s.group_key ?? "")) return false;
  const tx = must(await db().from("consent_texts").select("item_id").eq("workspace_id", s.workspace_id).eq("id", s.group_key!).maybeSingle()) as { item_id: string } | null;
  return !!tx && itemIsLegal(s.workspace_id, tx.item_id);
}
// 항목에 지금 동의한 고객 중 메일을 받을 수 있는 사람(변경 알림 대상). 쓸 주소가 없는 고객은 빠지고, 광고 수신 동의 항목은 메일을 끈 고객도 빠진다
export async function consenterItems(wsId: string, itemId: string): Promise<GroupItem[]> {
  const ids = await readAll<{ contact_id: string; text_id: string | null }>(() => db().from("consents").select("contact_id,text_id").eq("workspace_id", wsId).eq("item_id", itemId).eq("status", "granted"), ["contact_id"]);
  const textOf = new Map(ids.map((r) => [r.contact_id, r.text_id]));
  const { contacts, idents } = await loadContacts(wsId, [...textOf.keys()]);
  return classify(contacts, idents, true, await itemIsLegal(wsId, itemId)).items.map((i) => ({ contact_id: i.contact_id, email: i.email, name: i.name, text_id: textOf.get(i.contact_id ?? "") ?? null }));
}
// 알림 발송에 쌓인 받는 사람 전체를 안내 기록(kind=change)으로 남긴다
export const recordChangeNotices = (wsId: string, actor: SendActor, sendId: string, textId: string, itemId: string) =>
  rpc<{ recorded: number }>("cmd_consent_notice_change", { p_ws: wsId, p_actor: actorJson(actor), p_send: sendId, p_cycle: textId, p_item: itemId });
// 목록의 묶음 줄을 펼칠 때 보이는 받는 사람별 결과(앞쪽 몇 명)와 합계. 전체는 받는 사람별 기록 화면(/s/<id>/archive)이 보인다
// 변경 알림 묶음이 어느 약관의 어느 판인지(group_key 는 판의 id 다). lastDay: 고지를 다시 걸 수 있는 마지막 날
export type NoticeOf = { item: string; version: string; lastDay: string };
export async function noticesOf(wsId: string, sends: Pick<SendRow, "group_kind" | "group_key">[]): Promise<Map<string, NoticeOf>> {
  const ids = sends.filter((s) => s.group_kind === "change" && /^[0-9a-f-]{36}$/i.test(s.group_key ?? "")).map((s) => s.group_key!);
  if (!ids.length) return new Map();
  const tx = must(await db().from("consent_texts").select("id,item_id,effective_on,seq,notify_unfavorable").eq("workspace_id", wsId).in("id", ids)) as { id: string; item_id: string; effective_on: string; seq: number; notify_unfavorable: boolean | null }[];
  if (!tx.length) return new Map();
  const items = must(await db().from("consent_items").select("id,name").eq("workspace_id", wsId).in("id", [...new Set(tx.map((x) => x.item_id))])) as { id: string; name: string }[];
  const name = new Map(items.map((i) => [i.id, i.name]));
  return new Map(tx.map((x) => [x.id, { item: name.get(x.item_id) ?? "", version: versionName(x.effective_on, x.seq), lastDay: noticeSchedule(x.effective_on, !!x.notify_unfavorable, new Date()).notifyOn }]));
}
export type GroupPreview = { rows: { id: string; name: string | null; email: string; status: string; sent_at: string | null; opened_at: string | null; bounced_at: string | null }[]; total: number; bounced: number; failed: number };
export async function groupPreview(sendId: string, n = 4): Promise<GroupPreview> {
  const base = () => db().from("send_recipients").select("id", { count: "exact", head: true }).eq("send_id", sendId);
  const [rows, total, bounced, failed] = await Promise.all([
    db().from("send_recipients").select("id,name,email,status,sent_at,opened_at,bounced_at").eq("send_id", sendId).order("sent_at", { ascending: true, nullsFirst: false }).order("email").limit(n),
    base(), base().not("bounced_at", "is", null), base().eq("status", "failed"),
  ]);
  return { rows: must(rows) as GroupPreview["rows"], total: total.count ?? 0, bounced: bounced.count ?? 0, failed: failed.count ?? 0 };
}
