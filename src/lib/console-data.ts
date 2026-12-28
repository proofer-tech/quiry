import { signAvatar } from "./avatar-sign";
import "server-only";
import { periodRange, type InboxQuery, type InboxStatus } from "./inbox-filter";
import { selectMsgs } from "@/lib/chat/server";
import { db, must, parts, rpc, readAll, readIn } from "./db";
import type { ConsoleCtx } from "./console-auth";
import type { Attachment } from "./attachments";
import { attachmentPathOk, signAttachmentUrl } from "./attachment-storage";
import { maskIdentity, displayIdentity, identityMatches, phoneNeedle } from "./identity";
import { accountSiteIds, canSite } from "./site-scope";
import { t, type Locale } from "./i18n";
import { baseUrl, formBaseUrl } from "./base-url";
import { senderViewOf } from "./reply";
import { ARCHIVED_FORM, tabFilter } from "./form-group";

// 콘솔 조회. 쓰기는 하지 않는다(쓰기는 /api/console 의 명령 함수 호출).

export type Filter = "mine" | "all" | "unassigned" | "unread";
export type Status = "open" | "snoozed" | "closed";

export type ConvRow = {
  id: string; status: Status; contact_id: string; widget_id: string | null; assignee_account_id: string | null;
  last_message_at: string; last_message_preview: string | null; last_message_sender: string | null;
  operator_unread_count: number; snoozed_until: string | null; source: string; import_id?: string | null; form_id: string | null; started_at?: string | null; form_response_id?: string | null; // 설문으로 시작한 대화면 그 설문 id와 응답 id
  contact_label: string; widget_key: string | null; contact_avatar: { avatar_animal: string | null; avatar_color: string | null };
  locked: boolean; // Free 한도를 넘어 받아 둔 고객: 이름, 연락처, 내용을 내려주지 않는다
  credit_locked?: boolean; // 연락처 한도가 아니라 크레딧이 모자라 잠긴 대화(충전이나 월 지급으로 풀린다)
};

export type Identity = { kind: string; value: string; verified_at: string | null; display: string };

export function canReadAll(ctx: ConsoleCtx) { return ctx.can("conversation.read.all"); }
export function canReadAny(ctx: ConsoleCtx) { return ctx.can("conversation.read.all") || ctx.can("conversation.read.assigned"); }


// 사이트 범위: 권한 그룹의 사이트 권한은 고른 사이트에만 적용된다. 문의는 (보기 전체 권한이 있는 사이트) 또는 (내 담당이면서 담당 보기 권한이 있는 사이트)만 보인다.
// 사이트 없는 옛 문의(widget_id null)는 모든 사이트 범위 그룹만 본다. 서버는 서비스 키라 RLS 를 건너뛰어 여기서 직접 건다.
// db: 같은 범위를 DB 함수(contacts_page)에 넘기는 값. 볼 수 있는 문의가 없으면 null
export type ConvScope = { any: boolean; apply: <T extends { or: (f: string) => T }>(q: T) => T; sites: string[]; db: ConvScopeArgs | null };
export type ConvScopeArgs = { all: true } | { sites: string[]; null: boolean; mine_sites: string[]; mine_null: boolean };
const scopeCache = new WeakMap<ConsoleCtx, Promise<ConvScope>>();
export function convScope(ctx: ConsoleCtx): Promise<ConvScope> {
  let p = scopeCache.get(ctx);
  if (!p) { p = buildScope(ctx); scopeCache.set(ctx, p); }
  return p;
}
async function buildScope(ctx: ConsoleCtx): Promise<ConvScope> {
  if (ctx.isOwner) return { any: true, apply: (q) => q, sites: await accountSiteIds(ctx, []), db: { all: true } };
  const part = async (key: string) => {
    const [ids, nul] = await Promise.all([accountSiteIds(ctx, [key]), canSite(ctx, key, null)]);
    return { ids, nul, or: [ids.length ? `widget_id.in.(${ids.join(",")})` : "", nul ? "widget_id.is.null" : ""].filter(Boolean).join(",") };
  };
  const [all, asg, sites] = await Promise.all([part("conversation.read.all"), part("conversation.read.assigned"), accountSiteIds(ctx, ["conversation.read.all", "conversation.read.assigned"])]);
  const clauses = [all.or, asg.or ? `and(assignee_account_id.eq.${ctx.account.id},or(${asg.or}))` : ""].filter(Boolean);
  if (!clauses.length) return { any: false, apply: (q) => q.or("id.is.null"), sites: [], db: null };
  return { any: true, apply: (q) => q.or(clauses.join(",")), sites, db: { sites: all.ids, null: all.nul, mine_sites: asg.ids, mine_null: asg.nul } };
}

// 고객 범위: 모든 사이트 범위의 고객 권한이 있으면 전체(null), 아니면 고른 사이트에 연결된(contact_sites) 고객만
// ponytail: 연결 5000행까지만 훑는다. 더 커지면 account_site_ids 기반 rpc 로 옮긴다
// 고객 범위의 사이트 id. null 이면 전체(contacts_page 에도 이 값을 넘긴다)
export async function contactSiteIds(ctx: ConsoleCtx) {
  return (await canSite(ctx, "contact.read", null)) ? null : accountSiteIds(ctx, ["contact.read"]);
}
const contactCache = new WeakMap<ConsoleCtx, Promise<Set<string> | null>>();
export function contactScope(ctx: ConsoleCtx): Promise<Set<string> | null> {
  let p = contactCache.get(ctx);
  if (!p) {
    p = (async () => {
      const ids = await contactSiteIds(ctx);
      if (!ids) return null;
      if (!ids.length) return new Set<string>();
      const rows = await readAll<{ contact_id: string }>(() => db().from("contact_sites").select("contact_id").eq("workspace_id", ctx.workspace.id).in("widget_id", ids), ["contact_id", "widget_id"]);
      return new Set(rows.map((r) => r.contact_id));
    })();
    contactCache.set(ctx, p);
  }
  return p;
}

// 잠긴 고객인가(Free 연락처 한도 초과). 콘솔의 열람 경로는 이 값이 참이면 내용을 내려주지 않는다.
export async function isLocked(contactId: string) {
  const r = must(await db().from("contacts").select("locked_at").eq("id", contactId).maybeSingle()) as { locked_at: string | null } | null;
  return !!r?.locked_at;
}

// MCP, API 가 잠긴 고객을 열거나 바꾸려 할 때 던지는 오류 문구. 사람 팝업(PartnerDialog)과 같은 i18n 키 묶음(limit.contacts.*)을 쓴다.
// 기계가 읽는 코드(contact_limit_locked)가 앞에 붙고 도구 호출은 isError 로 멈춘다. 도구 설명과 같이 영어 고정.
export async function lockedMessage(workspaceId: string) {
  const n = await lockedCount(workspaceId);
  return `contact_limit_locked: ${t("en", "limit.contacts.title")}. ${t("en", "limit.contacts.body", { n: String(n) })} ${t("en", "limit.contacts.cta")}: ${baseUrl()}/#pricing`;
}

// 이 워크스페이스에서 잠긴 고객 수(Business 안내 팝업의 N)
export async function lockedCount(workspaceId: string) {
  const r = await db().from("contacts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).is("merged_into", null).eq("draft", false).not("locked_at", "is", null);
  return r.count ?? 0;
}

/** 크레딧이 모자라 받아만 둔(locked_at) 대화 수. 연락처 한도로 잠긴 대화는 lockedCount 쪽이다 */
export async function creditLockedCount(workspaceId: string) {
  const r = await db().from("conversations").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).not("locked_at", "is", null);
  return r.count ?? 0;
}

export async function identitiesOf(ctx: ConsoleCtx, contactIds: string[]) {
  if (!contactIds.length) return new Map<string, Identity[]>();
  // id 를 주소에 싣기 때문에 100개씩 끊는다(수백 개를 한 번에 보내면 URI too long)
  const rows: { contact_id: string; kind: string; value: string; verified_at: string | null }[] = [];
  for (let i = 0; i < contactIds.length; i += 100) {
    rows.push(...await readAll<(typeof rows)[number]>(() => db().from("contact_identities").select("contact_id,kind,value,verified_at").in("contact_id", contactIds.slice(i, i + 100)), ["created_at", "id"]));
  }
  const pii = ctx.can("contact.pii.read");
  const map = new Map<string, Identity[]>();
  for (const r of rows) {
    const list = map.get(r.contact_id) ?? [];
    list.push({ kind: r.kind, value: pii ? r.value : "", verified_at: r.verified_at, display: displayIdentity(r.kind, r.value, pii) });
    map.set(r.contact_id, list);
  }
  return map;
}

export function labelOf(name: string | null, ids: Identity[] | undefined, locale: Locale = "ko") {
  if (name) return name;
  const e = ids?.find((i) => i.kind === "email") ?? ids?.[0];
  return e ? e.display : t(locale, "console.common.unnamedCustomer");
}

// 사이트 아이콘: 직접 올린 파비콘(favicon_url) > 읽어 온 파비콘(favicon) > 없음(첫 글자)
export const siteIconOf = (w: { favicon?: string | null; favicon_url?: string | null }) => w.favicon_url || w.favicon || null;

export type WidgetRow = {
  id: string; key: string; name: string; favicon: string | null; favicon_url?: string | null;
  allowed_origins: string[]; favicon_origin: string | null; favicon_fetched_at: string | null;
};
// 권한 범위 안 사이트만
export async function widgetsOf(ctx: ConsoleCtx) {
  const ids = (await convScope(ctx)).sites;
  if (!ids.length) return [] as WidgetRow[];
  return (must(await db().from("widgets").select("id,key,name,favicon,favicon_url,allowed_origins,favicon_origin,favicon_fetched_at").eq("workspace_id", ctx.workspace.id).in("id", ids).order("key")) as WidgetRow[]).map((w) => ({ ...w, favicon: siteIconOf(w) }));
}

export async function membersOf(ctx: ConsoleCtx) {
  const rows = must(await db().from("memberships").select("account_id,status,accounts(id,email,name,avatar_url,avatar_animal,avatar_color)")
    .eq("workspace_id", ctx.workspace.id).eq("status", "active")) as unknown as { accounts: { id: string; email: string; name: string | null; avatar_url: string | null; avatar_animal: string | null; avatar_color: string | null } }[];
  return Promise.all(rows.map((r) => r.accounts).filter(Boolean).map((a) => signAvatar(a)));
}

// adv(상세 필터)가 있으면 status, widget, q 대신 adv 가 정한다. 메시지 내용이 필요한 조건(첨부, AI, 메모, 본문 검색)은 후보를 넉넉히 가져와 걸러낸다
// limit: Infinity 면 끝까지 읽는다(숫자를 세거나 결과를 다시 거르는 호출).
// 메시지 조건이 있으면 후보 500건까지만 훑는다. scanAll 이면 끝까지 훑는다(MCP: 결과에서 옛 문의가 말없이 빠지면 안 된다).
// ponytail: scanAll 은 후보 100건마다 메시지를 읽는다. 느려지면 전문 검색 인덱스를 둔다
export async function listConversations(ctx: ConsoleCtx, o: { filter: Filter; status: Status; widget?: string | null; q?: string | null; adv?: InboxQuery; limit?: number; contactId?: string; scanAll?: boolean }) {
  if (!canReadAny(ctx)) return [] as ConvRow[];
  const adv = o.adv;
  const msgNeeds = !!adv && (adv.attach || adv.ai || adv.note || (!!adv.q && (adv.in.includes("m") || adv.in.includes("n") || adv.in.includes("a"))));
  const scope = await convScope(ctx);
  // 탭 자리: 시작 안 된 설문 응답은 설문 보관 상태로 정한다(form-group.ts tabFilter)
  const build = () => {
  let q = scope.apply(db().from("conversations")
    .select(`id,status,contact_id,widget_id,assignee_account_id,last_message_at,created_at,last_message_preview,last_message_sender,operator_unread_count,snoozed_until,source,import_id,form_id,started_at,locked_at,contacts!inner(name,merged_into,avatar_animal,avatar_color,locked_at),widgets(key),${ARCHIVED_FORM}`))
    .eq("workspace_id", ctx.workspace.id).eq("arch.status", "archived")
    .order("last_message_at", { ascending: false });
  if (o.contactId) q = q.eq("contact_id", o.contactId);
  if (o.filter === "mine") q = q.eq("assignee_account_id", ctx.account.id);
  if (o.filter === "unassigned") q = q.is("assignee_account_id", null);
  if (o.filter === "unread") q = q.gt("operator_unread_count", 0);
  q = q.or(tabFilter(adv?.statuses.length ? adv.statuses : [o.status]));
  if (!adv) { if (o.widget) q = q.eq("widget_id", o.widget); }
  else {
    if (adv.sites.length) q = q.in("widget_id", adv.sites);
    if (adv.reply) q = q.eq("last_message_sender", adv.reply === "need" ? "contact" : "operator");
    if (adv.assignees.length) {
      const ids = adv.assignees.filter((x) => x !== "none").map((x) => (x === "me" ? ctx.account.id : x)).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
      q = q.or([...(adv.assignees.includes("none") ? ["assignee_account_id.is.null"] : []), ...(ids.length ? [`assignee_account_id.in.(${ids.join(",")})`] : [])].join(",") || "id.is.null");
    }
    const col = adv.dateBy === "start" ? "created_at" : "last_message_at", pr = periodRange(adv);
    if (pr.from) q = q.gte(col, pr.from);
    if (pr.to) q = q.lt(col, pr.to);
    if (adv.unread) q = q.gt("operator_unread_count", 0);
    if (adv.imported) q = q.neq("source", "quiry");
  }
  return q;
  };
  const rows = ((msgNeeds ? o.scanAll : o.limit === Infinity) ? await readAll(build, ["id"]) : must(await build().limit(msgNeeds ? 500 : o.limit ?? 100))) as unknown as (Omit<ConvRow, "contact_label" | "widget_key" | "contact_avatar" | "locked"> & { created_at?: string; locked_at?: string | null; contacts: { name: string | null; avatar_animal: string | null; avatar_color: string | null; locked_at: string | null }; widgets: { key: string } | null })[];
  // 잠긴 고객은 이름, 연락처, 내용을 여기서 비운다(아래 검색은 잠긴 줄을 건너뛰어 숨긴 값으로 찾지 않는다)
  const ids = await identitiesOf(ctx, [...new Set(rows.filter((r) => !r.contacts?.locked_at && !r.locked_at).map((r) => r.contact_id))]);
  // 크레딧이 모자라 받아만 둔 대화(conversations.locked_at)도 같은 모양으로 잠근다. 충전이나 월 지급으로 풀린다
  let out: ConvRow[] = rows.map(({ contacts, widgets, locked_at: creditLocked, ...r }) => contacts?.locked_at || creditLocked
    ? { ...r, last_message_preview: null, last_message_sender: null, contact_label: "", contact_avatar: { avatar_animal: null, avatar_color: null }, widget_key: widgets?.key ?? null, locked: true, credit_locked: !!creditLocked && !contacts?.locked_at }
    : { ...r, contact_label: labelOf(contacts?.name ?? null, ids.get(r.contact_id), ctx.locale), contact_avatar: { avatar_animal: contacts?.avatar_animal ?? null, avatar_color: contacts?.avatar_color ?? null }, widget_key: widgets?.key ?? null, locked: false });
  // 설문 뱃지가 응답 상세로 가도록 응답 id 를 붙인다(대화당 마지막 제출 1건)
  const fids = out.filter((r) => r.form_id && !r.locked).map((r) => r.id);
  if (fids.length) {
    const resp: { id: string; conversation_id: string }[] = [];
    for (let i = 0; i < fids.length; i += 100) {
      resp.push(...await readAll<(typeof resp)[number]>(() => db().from("form_responses").select("id,conversation_id").in("conversation_id", fids.slice(i, i + 100)).eq("draft", false), ["created_at", "id"]));
    }
    const byC = new Map(resp.map((x) => [x.conversation_id, x.id]));
    out = out.map((r) => (byC.has(r.id) ? { ...r, form_response_id: byC.get(r.id) } : r));
  }
  const text = adv ? adv.q : o.q;
  const where = adv ? adv.in : ["m", "c"];
  const needle = text?.toLowerCase();
  if (!msgNeeds) {
    if (needle) out = out.filter((r) => !r.locked && ((where.includes("c") && (r.contact_label.toLowerCase().includes(needle) || (ids.get(r.contact_id) ?? []).some((i) => identityMatches(i.kind, i.value, needle)))) || (where.includes("m") && (r.last_message_preview ?? "").toLowerCase().includes(needle))));
    return out;
  }
  // 메시지 조건: 후보 문의를 100건씩 끊어 메시지를 읽고 맞는 문의만 남긴다(메시지 본문을 한꺼번에 들고 있지 않는다)
  type M = { conversation_id: string; kind: string; body: string; attachments: { name?: string }[] | null; ai: boolean };
  const match = (r: ConvRow, ms: M[]) => {
    if (adv!.attach && !ms.some((m) => m.kind === "message" && (m.attachments ?? []).length)) return false;
    if (adv!.ai && !ms.some((m) => m.ai)) return false;
    if (adv!.note && !ms.some((m) => m.kind === "note")) return false;
    if (!needle) return true;
    return (where.includes("c") && (r.contact_label.toLowerCase().includes(needle) || (ids.get(r.contact_id) ?? []).some((i) => identityMatches(i.kind, i.value, needle))))
      || (where.includes("m") && ((r.last_message_preview ?? "").toLowerCase().includes(needle) || ms.some((m) => m.kind === "message" && m.body.toLowerCase().includes(needle))))
      || (where.includes("n") && ms.some((m) => m.kind === "note" && m.body.toLowerCase().includes(needle)))
      || (where.includes("a") && ms.some((m) => (m.attachments ?? []).some((a) => (a.name ?? "").toLowerCase().includes(needle))));
  };
  const hit = new Set<string>();
  for (const part of parts(out.filter((r) => !r.locked))) {
    const byConv = new Map<string, M[]>();
    for (const m of await readAll<M>(() => db().from("messages").select("conversation_id,kind,body,attachments,ai").in("conversation_id", part.map((r) => r.id)), ["id"])) {
      const l = byConv.get(m.conversation_id) ?? []; l.push(m); byConv.set(m.conversation_id, l);
    }
    for (const r of part) if (match(r, byConv.get(r.id) ?? [])) hit.add(r.id);
  }
  out = out.filter((r) => (r.locked ? !needle && !adv!.attach && !adv!.ai && !adv!.note : hit.has(r.id)));
  return out.slice(0, o.limit ?? 100);
}

// 상세 필터 다이얼로그의 숫자: 항목마다 그 항목만 뺀 나머지 조건으로 센다
export async function inboxFacets(ctx: ConsoleCtx, filter: Filter, adv: InboxQuery) {
  // 시작 안 된 설문 응답(설문 대화인데 started_at 이 비어 있음)은 진행 중 숫자에서 뺀다
  const run = async (a: InboxQuery, started = true) => (await listConversations(ctx, { filter, status: "open", adv: a, limit: Infinity })).filter((r) => !started || !r.form_id || r.started_at);
  const allSt: InboxStatus[] = ["open", "snoozed", "closed"];
  const [total, st, site, asg] = await Promise.all([
    run({ ...adv, statuses: adv.statuses.length ? adv.statuses : ["open"] }),
    Promise.all(allSt.map((s) => run({ ...adv, statuses: [s] }, s === "open"))), run({ ...adv, sites: [], statuses: adv.statuses.length ? adv.statuses : ["open"] }),
    run({ ...adv, assignees: [], statuses: adv.statuses.length ? adv.statuses : ["open"] }),
  ]);
  const bySite: Record<string, number> = {};
  for (const r of site) if (r.widget_id) bySite[r.widget_id] = (bySite[r.widget_id] ?? 0) + 1;
  return { total: total.length, status: Object.fromEntries(allSt.map((s, i) => [s, st[i].length])), site: bySite, none: asg.filter((r) => !r.assignee_account_id).length };
}

// 받은 문의 왼쪽 숫자 = 그 항목을 누르면 목록에 보일 진행 중 문의 수.
// 보기 숫자는 고른 사이트 안에서, 사이트 숫자는 고른 보기 안에서 센다(listConversations 와 같은 조건).
export async function counts(ctx: ConsoleCtx, o: { widget?: string | null; filter?: Filter } = {}) {
  const scope = await convScope(ctx);
  const base = () => {
    const q = scope.apply(db().from("conversations").select("id", { count: "exact", head: true })).eq("workspace_id", ctx.workspace.id).eq("status", "open").or("form_id.is.null,started_at.not.is.null"); // 시작 안 된 설문 응답은 뺀다
    return o.widget ? q.eq("widget_id", o.widget) : q;
  };
  const [mine, every, unassigned, unread] = await Promise.all([
    base().eq("assignee_account_id", ctx.account.id),
    base(),
    base().is("assignee_account_id", null),
    base().gt("operator_unread_count", 0),
  ]);
  // 사이트별 진행 중 문의 수(내 범위, 고른 보기 안에서)
  const bySite = () => {
    let q = scope.apply(db().from("conversations").select("widget_id")).eq("workspace_id", ctx.workspace.id).eq("status", "open").or("form_id.is.null,started_at.not.is.null");
    if (o.filter === "mine") q = q.eq("assignee_account_id", ctx.account.id);
    if (o.filter === "unassigned") q = q.is("assignee_account_id", null);
    if (o.filter === "unread") q = q.gt("operator_unread_count", 0);
    return q;
  };
  const byWidget: Record<string, number> = {};
  for (const r of await readAll<{ widget_id: string | null }>(bySite, ["id"])) if (r.widget_id) byWidget[r.widget_id] = (byWidget[r.widget_id] ?? 0) + 1;
  return { mine: mine.count ?? 0, all: every.count ?? 0, unassigned: unassigned.count ?? 0, unread: unread.count ?? 0, byWidget };
}

export async function conversationDetail(ctx: ConsoleCtx, id: string) {
  const scope = await convScope(ctx);
  const c = must(await scope.apply(db().from("conversations").select("*")).eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    (ConvRow & { page_url: string | null; spot: string | null; created_at: string; has_full_history: boolean; contact_last_read_at: string | null }) | null;
  if (!c) return null;
  if (await isLocked(c.contact_id)) return "locked" as const;
  if ((c as { locked_at?: string | null }).locked_at) return "credit_locked" as const; // 대화 내용은 서버에서 그리지 않는다(크레딧으로 잠긴 대화 포함)
  const messages = await selectMsgs<{ id: string; sender_type: string; sender_account_id: string | null; kind: string; body: string; attachments: Attachment[]; created_at: string; client_key?: string | null; ai?: boolean; via?: string | null; sender_view?: { name?: string } | null; sender_token_name?: string | null }>("id,sender_type,sender_account_id,kind,body,attachments,created_at,ai,via,sender_view,sender_token_name",
    (cols) => db().from("messages").select(cols).eq("conversation_id", id).order("created_at"));
  // 저장된 sender_view 가 없는 옛 운영자 답장은 지금 응대 표시 설정으로 계산한 고객용 이름을 채운다(계정과 토큰이 같으면 한 번만 계산)
  const legacy = new Map<string, Promise<{ name: string }>>();
  await Promise.all(messages.filter((m) => m.sender_type === "operator" && m.kind === "message" && !m.sender_view?.name && m.sender_account_id).map(async (m) => {
    const k = `${m.sender_account_id}|${m.ai ? 1 : 0}|${m.sender_token_name ?? ""}`;
    if (!legacy.has(k)) legacy.set(k, senderViewOf(ctx.workspace.id, c.widget_id, m.sender_account_id!, m.ai ? { tokenName: m.sender_token_name ?? null } : undefined));
    m.sender_view = { name: (await legacy.get(k)!).name };
  }));
  // 비공개 버킷의 image, file 은 서명 주소(10분)를 붙여 내려준다. 이 대화가 속한 워크스페이스 경로만 서명한다
  await Promise.all(messages.flatMap((m) => (m.attachments ?? []).map(async (a) => {
    if ((a.type === "image" || a.type === "file") && attachmentPathOk(a.path, ctx.workspace.id)) a.url = (await signAttachmentUrl(a.path)) ?? undefined;
  })));
  const contact = await contactDetail(ctx, c.contact_id);
  if (contact === "locked") return "locked" as const;
  const viewers = must(await db().from("operator_presence").select("account_id,last_seen_at").eq("conversation_id", id)
    .gt("last_seen_at", new Date(Date.now() - 45_000).toISOString())) as { account_id: string }[];
  return { conversation: c, messages, contact, viewers: viewers.map((v) => v.account_id), notices: await contactNotices(id), contactReads: await contactReads(id), formCard: await formCardOf(ctx, c) };
}

// 설문으로 시작한 대화의 카드: 미리 보기는 질문 4개까지, 전체는 form 호스트 응답 화면으로 간다.
export const FORM_CARD_MAX = 4;
async function formCardOf(ctx: ConsoleCtx, c: { id: string; form_id?: string | null; widget_id?: string | null }) {
  if (!c.form_id) return null;
  const [form, qs, res] = await Promise.all([
    db().from("forms").select("id,title").eq("id", c.form_id).eq("workspace_id", ctx.workspace.id).maybeSingle(),
    db().from("form_questions").select("key,label,hidden,position,kind").eq("form_id", c.form_id).order("position"),
    db().from("form_responses").select("id,answers,contact_verified,created_at").eq("form_id", c.form_id).eq("conversation_id", c.id).eq("draft", false).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const f = must(form) as { id: string; title: string } | null;
  if (!f) return null;
  if (!(await canSite(ctx, "form.response.read", (c as { widget_id?: string | null }).widget_id ?? null))) return null; // 응답 내용은 응답 보기 권한이 있어야 보인다
  const questions = must(qs) as { key: string; label: string; hidden: boolean; kind: string }[];
  const resp = must(res) as { id: string; answers: Record<string, unknown>; contact_verified: boolean | null; created_at: string } | null;
  const answers = (resp?.answers ?? {}) as Record<string, unknown>;
  // 확인 안 된 응답의 이메일은 identity 로 합치지 않고, 칩만 이 응답을 근거로 보인다
  const unverifiedEmail = !!resp && resp.contact_verified === false && questions.some((q) => q.kind === "email" && typeof answers[q.key] === "string" && !!(answers[q.key] as string).trim());
  const val = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v));
  const rows = questions.slice(0, FORM_CARD_MAX).map((q) => ({ label: q.hidden ? q.key : q.label || q.key, hidden: q.hidden, value: val(answers[q.key]) }));
  return { id: f.id, title: f.title, unverifiedEmail, at: resp?.created_at ?? null, rows, total: questions.length, href: `${formBaseUrl()}/console/${ctx.workspace.slug}/f/${f.id}/responses${resp ? `?r=${resp.id}` : ""}` }; // 이 대화의 응답 상세 시트를 바로 연다
}

// 이 대화에서 고객에게 실제로 나간 답변 알림. 알림 1건(같은 답장으로 나간 것)의 전송 완료된 수단을 한 묶음으로 돌려준다.
async function contactNotices(conversationId: string) {
  const r = await db().from("notifications").select("id,deliveries(status,sent_at,channel_adapters(kind))")
    .eq("conversation_id", conversationId).eq("audience", "contact").order("created_at");
  const none = [] as { first_sent_at: string; kinds: string[]; times: { kind: string; at: string }[] }[];
  if (r.error) return none;
  const rows = (r.data ?? []) as unknown as { deliveries: { status: string; sent_at: string | null; channel_adapters: { kind: string } | null }[] }[];
  return rows.flatMap((n) => {
    const times = n.deliveries.filter((d) => d.status === "sent" && d.sent_at).map((d) => ({ kind: d.channel_adapters?.kind ?? "email", at: d.sent_at! })).sort((x, y) => x.at.localeCompare(y.at));
    return times.length ? [{ first_sent_at: times[0].at, kinds: [...new Set(times.map((x) => x.kind))], times }] : [];
  });
}

// 고객이 이 대화를 읽은 시각들(최근 30건, 오래된 것부터). 마지막 상담원 답장 이후 첫 읽음을 화면에서 고른다.
async function contactReads(conversationId: string) {
  const r = await db().from("events").select("created_at").eq("type", "conversation.read").eq("aggregate_id", conversationId)
    .eq("actor->>type", "contact").order("created_at", { ascending: false }).limit(30);
  if (r.error) return [] as string[];
  return ((r.data ?? []) as { created_at: string }[]).map((e) => e.created_at).reverse();
}

export async function contactDetail(ctx: ConsoleCtx, contactId: string) {
  const c = must(await db().from("contacts").select("id,name,memo,external_id,last_seen_at,created_at,merged_into,source,avatar_animal,avatar_color,locked_at,draft")
    .eq("id", contactId).eq("workspace_id", ctx.workspace.id).is("deleted_at", null).maybeSingle()) as
    { id: string; name: string | null; memo: string | null; external_id: string | null; last_seen_at: string | null; created_at: string; merged_into: string | null; source: string; avatar_animal: string | null; avatar_color: string | null; locked_at: string | null; draft: boolean } | null;
  if (!c) return null;
  const cs = await contactScope(ctx);
  if (cs && !cs.has(c.id)) return null;
  if (c.locked_at) return "locked" as const;
  const ids = (await identitiesOf(ctx, [c.id])).get(c.id) ?? [];
  const devices = must(await db().from("devices").select("id,user_agent,last_active_at,panel_open,created_at").eq("contact_id", c.id)
    .order("last_active_at", { ascending: false, nullsFirst: false }).limit(10)) as { id: string; user_agent: string | null; last_active_at: string | null; panel_open: boolean }[];
  const convQ = (await convScope(ctx)).apply(db().from("conversations").select("id,status,last_message_at,last_message_preview,assignee_account_id")).eq("contact_id", c.id)
    .order("last_message_at", { ascending: false }).limit(50);
  const conversations = canReadAny(ctx) ? (must(await convQ) as { id: string; status: string; last_message_at: string; last_message_preview: string | null }[]) : [];
  return { ...c, label: labelOf(c.name, ids, ctx.locale), identities: ids, devices, conversations };
}

// 고객 요약 카드(이름 위에 올렸을 때). 고객 상세와 같은 권한, 사이트 범위, 연락처 가림 규칙을 따른다.
// 고객에 대한 값만 내려준다(문의 하나에 붙은 담당자 등은 넣지 않는다). Free 한도로 잠긴 고객은 잠김 표시만.
export type ContactCard = {
  id: string; locked: boolean; label: string; avatar: { avatar_animal: string | null; avatar_color: string | null };
  email: { display: string; verified: boolean } | null; sites: string[]; count: number; first_at: string | null;
  last: { preview: string | null; status: Status; at: string } | null;
};
export async function contactCard(ctx: ConsoleCtx, contactId: string): Promise<ContactCard | null> {
  const c = must(await db().from("contacts").select("id,name,created_at,avatar_animal,avatar_color,locked_at")
    .eq("id", contactId).eq("workspace_id", ctx.workspace.id).is("deleted_at", null).maybeSingle()) as { id: string; name: string | null; created_at: string; avatar_animal: string | null; avatar_color: string | null; locked_at: string | null } | null;
  if (!c) return null;
  const cs = await contactScope(ctx);
  if (cs && !cs.has(c.id)) return null;
  const none = { avatar_animal: null, avatar_color: null };
  if (c.locked_at) return { id: c.id, locked: true, label: "", avatar: none, email: null, sites: [], count: 0, first_at: null, last: null };
  const ids = (await identitiesOf(ctx, [c.id])).get(c.id) ?? [];
  const em = ids.find((i) => i.kind === "email");
  const convs = canReadAny(ctx)
    ? (must(await (await convScope(ctx)).apply(db().from("conversations").select("status,widget_id,created_at,last_message_at,last_message_preview")).eq("contact_id", c.id).order("last_message_at", { ascending: false }).limit(200)) as { status: Status; widget_id: string | null; created_at: string; last_message_at: string; last_message_preview: string | null }[])
    : [];
  const visible = await accountSiteIds(ctx, ["contact.read"]);
  const wids = (must(await db().from("contact_sites").select("widget_id").eq("workspace_id", ctx.workspace.id).eq("contact_id", c.id)) as { widget_id: string }[]).map((r) => r.widget_id).filter((w) => visible.includes(w));
  const sites = wids.length ? (must(await db().from("widgets").select("name,display_name").in("id", wids)) as { name: string; display_name: string | null }[]).map((w) => w.display_name || w.name) : [];
  const first = convs.length ? convs.reduce((m, v) => (v.created_at < m ? v.created_at : m), convs[0].created_at) : null;
  const l = convs[0];
  return {
    id: c.id, locked: false, label: labelOf(c.name, ids, ctx.locale), avatar: { avatar_animal: c.avatar_animal, avatar_color: c.avatar_color },
    email: em ? { display: em.display, verified: !!em.verified_at } : null, sites, count: convs.length, first_at: first ?? (convs.length ? null : c.created_at),
    last: l ? { preview: l.last_message_preview, status: l.status, at: l.last_message_at } : null,
  };
}

export async function listContacts(ctx: ConsoleCtx, q?: string | null) {
  const query = () => db().from("contacts").select("id,name,last_seen_at,created_at,source,avatar_animal,avatar_color").eq("workspace_id", ctx.workspace.id)
    .is("merged_into", null).is("deleted_at", null).is("locked_at", null).order("last_seen_at", { ascending: false, nullsFirst: false }).limit(200);
  let matchIds: string[] | null = null;
  if (q && q.trim()) {
    const s = q.trim().toLowerCase().replace(/[%,()]/g, "");
    const byIdent = ctx.can("contact.pii.read")
      ? (must(await db().from("contact_identities").select("contact_id").eq("workspace_id", ctx.workspace.id).or(phoneNeedle(s) ? `value.ilike.%${s}%,value.ilike.%${phoneNeedle(s)}%` : `value.ilike.%${s}%`).limit(200)) as { contact_id: string }[]).map((r) => r.contact_id)
      : [];
    const byName = (must(await db().from("contacts").select("id").eq("workspace_id", ctx.workspace.id).is("deleted_at", null).ilike("name", `%${s}%`).limit(200)) as { id: string }[]).map((r) => r.id);
    matchIds = [...new Set([...byIdent, ...byName])];
    if (!matchIds.length) return [];
  }
  const cs = await contactScope(ctx);
  type C = { id: string; name: string | null; last_seen_at: string | null; created_at: string; source: string; avatar_animal: string | null; avatar_color: string | null };
  let found: C[];
  if (!matchIds) found = must(await query()) as C[];
  else {
    found = [];
    for (const p of parts(matchIds)) found.push(...must(await query().in("id", p)) as C[]);
    found.sort((a, b) => (Date.parse(b.last_seen_at ?? "") || 0) - (Date.parse(a.last_seen_at ?? "") || 0)).splice(200);
  }
  const rows = found.filter((r) => !cs || cs.has(r.id));
  const ids = await identitiesOf(ctx, rows.map((r) => r.id));
  const convCounts = rows.length
    ? (must(await db().from("conversations").select("contact_id").in("contact_id", rows.map((r) => r.id))) as { contact_id: string }[])
    : [];
  const cc = new Map<string, number>();
  convCounts.forEach((r) => cc.set(r.contact_id, (cc.get(r.contact_id) ?? 0) + 1));
  return rows.map((r) => ({ ...r, label: labelOf(r.name, ids.get(r.id), ctx.locale), identities: ids.get(r.id) ?? [], conversation_count: cc.get(r.id) ?? 0 }));
}

export async function mergeCandidates(ctx: ConsoleCtx, contactId: string) {
  const rows = await rpc<{ contact_id: string; name: string | null; kind: string; value: string; last_seen_at: string | null }[]>("c_merge_candidates", { p_contact: contactId });
  const pii = ctx.can("contact.pii.read");
  // 잠긴 고객은 같은 고객 후보에 넣지 않는다(숨긴 연락처가 후보로 드러나면 안 된다)
  const ids = [...new Set(rows.map((r) => r.contact_id))];
  const locked = new Set(ids.length ? (must(await db().from("contacts").select("id,locked_at").in("id", ids)) as { id: string; locked_at: string | null }[]).filter((r) => r.locked_at).map((r) => r.id) : []);
  return rows.filter((r) => !locked.has(r.contact_id)).map((r) => ({ ...r, value: pii ? r.value : maskIdentity(r.kind, r.value) }));
}

export async function timeline(ctx: ConsoleCtx, contactId: string) {
  if (!canReadAny(ctx)) return [];
  const cq = (await convScope(ctx)).apply(db().from("conversations").select("id,status,created_at")).eq("contact_id", contactId).eq("workspace_id", ctx.workspace.id);
  const convs = must(await cq) as { id: string; status: string; created_at: string }[];
  if (!convs.length) return [];
  const msgs = must(await db().from("messages").select("id,conversation_id,sender_type,sender_account_id,kind,body,created_at")
    .in("conversation_id", convs.map((c) => c.id)).order("created_at").limit(1000)) as
    { id: string; conversation_id: string; sender_type: string; sender_account_id: string | null; kind: string; body: string; created_at: string }[];
  return msgs;
}

export async function unreadTotal(ctx: ConsoleCtx) {
  if (!canReadAny(ctx)) return 0;
  return (await (await convScope(ctx)).apply(db().from("conversations").select("id", { count: "exact", head: true })).eq("workspace_id", ctx.workspace.id).neq("status", "closed").gt("operator_unread_count", 0)).count ?? 0;
}

// 삭제 예약 안내 화면용: 워크스페이스의 첨부 원본 목록(최근 200개). 대화 범위 판정은 attachment-url 이 한다.
// ponytail: 메시지를 최근순으로 읽어 JS 에서 거른다. 첨부 전용 표나 인덱스는 규모가 커지면.
export async function attachmentList(wsId: string) {
  const rows = must(await db().from("messages").select("conversation_id,attachments,created_at").eq("workspace_id", wsId)
    .not("attachments", "eq", "[]").order("created_at", { ascending: false }).limit(1000)) as { conversation_id: string; attachments: Attachment[] | null; created_at: string }[];
  const out: { conversation: string; path: string; name: string; at: string; who?: string }[] = [];
  for (const r of rows) for (const a of r.attachments ?? []) {
    if ((a.type === "image" || a.type === "file") && out.length < 200) out.push({ conversation: r.conversation_id, path: a.path, name: a.name, at: r.created_at });
  }
  const ids = [...new Set(out.map((o) => o.conversation))];
  if (!ids.length) return out;
  const convs = must(await db().from("conversations").select("id,contact_id").in("id", ids)) as { id: string; contact_id: string }[];
  const cids = [...new Set(convs.map((c) => c.contact_id))];
  const names = new Map((must(await db().from("contacts").select("id,name").in("id", cids)) as { id: string; name: string | null }[]).map((c) => [c.id, c.name]));
  const who = new Map(convs.map((c) => [c.id, names.get(c.contact_id) ?? undefined]));
  return out.map((o) => ({ ...o, who: who.get(o.conversation) }));
}
