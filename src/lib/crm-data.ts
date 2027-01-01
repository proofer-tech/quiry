import { servicesOn } from "./services-on";
import "server-only";
import { firstReplyGap, isAgentReply } from "@/lib/reply-rules";
import { INTL_LOCALE, t as tr, tn, type Locale } from "./i18n";
import { db, must, readAll, parts, readIn, rpc } from "./db";
import type { ConsoleCtx } from "./console-auth";
import { siteIconOf, canReadAny, contactScope, contactSiteIds, convScope, labelOf, type Identity } from "./console-data";
import { displayIdentity, identityMatches, phoneNeedle } from "./identity";
import { linkActivities, type LinkActivity } from "./contact-link-activity";
import { termSites } from "./consent-items";
import { listFieldDefs, listTags, type FieldDef, type Tag } from "./lead";
import { consentDue } from "./consent-due";
import { CHANNEL_OF, CONSENT_STATUSES, consentMatch, type ConsentCond, type ConsentChannel, type ConsentFacts, type ConsentStatus } from "./consent-filter";
import { isTermsName } from "./import-consent";

// 고객 목록(검색 사이드바)과 고객 상세(CRM) 조회. 쓰기는 하지 않는다.

const DAY = 86_400_000;

export type SiteRef = { id: string; name: string; favicon: string | null };
type Conv = {
  id: string; contact_id: string; status: string; widget_id: string | null; assignee_account_id: string | null;
  last_message_at: string; last_message_sender: string | null; created_at: string;
};

export type ContactRow = {
  id: string; name: string | null; avatar_animal?: string | null; avatar_color?: string | null; label: string; source: string; created_at: string; last_seen_at: string | null;
  identities: Identity[];
  firstSeen: string; total: number; open: number; snoozed: number; closed: number;
  lastConvAt: string | null; waitingSince: string | null;
  sites: string[]; assignees: string[];
  fields?: Record<string, string>; // 내가 켠 추가 필드 열의 값(field id -> 값)
  tags: Tag[]; // 잠긴 고객은 빈 배열(값을 숨긴다)
  draft: boolean; // 임시 고객: 이름, 이메일, 휴대폰, 회원 ID 가 모두 비어 있다(contacts.draft)
  locked?: boolean; // Free 한도로 잠긴 고객: 이름, 연락처, 내용 없이 사이트와 처음 방문, 문의 건수만 담는다
};

export type ContactQuery = {
  q?: string; sites?: string[]; status?: string[]; who?: string[]; seen?: string; contact?: string[]; src?: string[]; first?: string;
  view?: string; sort?: string;
  drafts?: boolean; // 임시 고객도 포함. 기본은 뺀다
  imp?: string; // 가져오기 한 번에 든 고객만(import_contacts). 없는 id 는 0명
  sendMail?: string[]; // 발송 상태(off 모든 메일 받지 않기, bounced 반송). 센드를 켠 워크스페이스에서만 쓴다. 옛 저장 조건의 on 도 읽는다
  consent?: ConsentCond; // 동의 조건(항목 하나, 채널, 상태, 사이트, 버전). consents 를 조회한다
  tags?: string[]; tagAll?: boolean; fields?: Record<string, string>; // 태그 id, '모두' 여부, { 필드 id: 조건 } (docs/contact-tags.md 4절)
};

// 필드 조건 하나: 텍스트와 링크는 포함, 선택은 같음, 숫자와 날짜는 '시작..끝'(한쪽은 비울 수 있다)
export function fieldMatch(d: Pick<FieldDef, "kind">, cond: string, value: string | undefined): boolean {
  if (value === undefined) return false;
  if (d.kind === "text" || d.kind === "link") return value.toLowerCase().includes(cond.toLowerCase());
  if (d.kind === "select") return value === cond;
  const [a, b] = cond.includes("..") ? cond.split("..") : [cond, cond];
  if (d.kind === "number") { const n = Number(value); return (!a || n >= Number(a)) && (!b || n <= Number(b)); }
  return (!a || value >= a) && (!b || value <= b); // date: YYYY-MM-DD 는 문자열 순서가 날짜 순서다
}

// 접근 가능한 문의: 전체 보기 권한이 없으면 내 담당만
async function convsOf(ctx: ConsoleCtx) {
  if (!canReadAny(ctx)) return [] as Conv[];
  const scope = await convScope(ctx);
  return readAll<Conv>(() => scope.apply(db().from("conversations").select("id,contact_id,status,widget_id,assignee_account_id,last_message_at,last_message_sender,created_at"))
    .eq("workspace_id", ctx.workspace.id), ["id"]);
}

// 권한 범위 안 사이트만(사이트 필터와 고객 상세의 사이트 칩)
export async function sitesOf(ctx: ConsoleCtx) {
  const ids = (await convScope(ctx)).sites;
  if (!ids.length) return [] as SiteRef[];
  return (must(await db().from("widgets").select("id,name,favicon,favicon_url").eq("workspace_id", ctx.workspace.id).in("id", ids).order("key")) as (SiteRef & { favicon_url: string | null })[]).map(({ favicon_url, ...s }) => ({ ...s, favicon: siteIconOf({ favicon: s.favicon, favicon_url }) }));
}

// 처음 방문: 이관한 고객은 가져온 시각이 created_at 이라, 가장 이른 문의 시각과 비교해 앞선 쪽
function firstSeenOf(createdAt: string, convs: { created_at: string; last_message_at: string }[]) {
  return [createdAt, ...convs.flatMap((x) => [x.created_at, x.last_message_at])].filter(Boolean).sort()[0];
}

function aggregate(c: { id: string; created_at: string }, mine: Conv[]) {
  const open = mine.filter((x) => x.status === "open");
  const waiting = open.filter((x) => x.last_message_sender === "contact").map((x) => x.last_message_at).sort();
  const last = mine.map((x) => x.last_message_at).sort().at(-1) ?? null;
  return {
    firstSeen: firstSeenOf(c.created_at, mine), total: mine.length, open: open.length,
    snoozed: mine.filter((x) => x.status === "snoozed").length, closed: mine.filter((x) => x.status === "closed").length,
    lastConvAt: last, waitingSince: waiting[0] ?? null,
    sites: [...new Set(mine.map((x) => x.widget_id).filter(Boolean) as string[])],
    assignees: [...new Set(mine.map((x) => x.assignee_account_id).filter(Boolean) as string[])],
  };
}

// 같은 연락처(종류+값)를 가진 고객이 둘 이상이면 합치기 후보
function duplicateIds(rows: { contact_id: string; kind: string; value: string }[]) {
  const by = new Map<string, Set<string>>();
  for (const r of rows) {
    const k = `${r.kind}:${r.value.toLowerCase()}`;
    const s = by.get(k) ?? new Set<string>();
    s.add(r.contact_id); by.set(k, s);
  }
  const out = new Set<string>();
  for (const s of by.values()) if (s.size > 1) s.forEach((id) => out.add(id));
  return out;
}

async function messageMatches(ctx: ConsoleCtx, q: string) {
  if (!canReadAny(ctx)) return new Set<string>();
  const s = q.replace(/[%,()]/g, "");
  const m = must(await db().from("messages").select("conversation_id").eq("workspace_id", ctx.workspace.id).ilike("body", `%${s}%`).limit(500)) as { conversation_id: string }[];
  if (!m.length) return new Set<string>();
  const scope = await convScope(ctx);
  const rows = await readIn<{ contact_id: string }>([...new Set(m.map((x) => x.conversation_id))], (p) => scope.apply(db().from("conversations").select("contact_id")).in("id", p), ["id"]);
  return new Set(rows.map((x) => x.contact_id));
}

type IdentRow = { contact_id: string; kind: string; value: string; verified_at: string | null };
function identityMap(rows: IdentRow[], pii: boolean) {
  const out = new Map<string, Identity[]>();
  for (const r of rows) {
    const l = out.get(r.contact_id) ?? [];
    l.push({ kind: r.kind, value: pii ? r.value : "", verified_at: r.verified_at, display: displayIdentity(r.kind, r.value, pii) });
    out.set(r.contact_id, l);
  }
  return out;
}
function tagsByContact(rows: { contact_id: string; tag_id: string }[], tags: Tag[]) {
  const tagById = new Map(tags.map((x) => [x.id, x]));
  const out = new Map<string, Tag[]>();
  for (const r of rows) { const x = tagById.get(r.tag_id); if (x) out.set(r.contact_id, [...(out.get(r.contact_id) ?? []), x]); }
  for (const l of out.values()) l.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return out;
}
function valuesByContact(rows: { contact_id: string; field_id: string; value: string }[]) {
  const out = new Map<string, Record<string, string>>();
  for (const r of rows) out.set(r.contact_id, { ...(out.get(r.contact_id) ?? {}), [r.field_id]: r.value });
  return out;
}
// 잠긴 고객 행: 이름, 연락처, 내용 없이 사이트와 처음 방문, 문의 건수만 담는다
function lockedRow(ctx: ConsoleCtx, c: { id: string; draft: boolean; created_at: string }, ag: { firstSeen: string; total: number; sites: string[] }): ContactRow {
  return { id: c.id, draft: c.draft, name: null, label: c.draft ? tr(ctx.locale, "console.common.unnamedCustomer") : "", source: "", created_at: c.created_at, last_seen_at: null, identities: [], tags: [], firstSeen: ag.firstSeen, total: ag.total, sites: ag.sites, open: 0, snoozed: 0, closed: 0, lastConvAt: null, waitingSince: null, assignees: [], locked: true };
}

const within = (iso: string | null, days: number) => !!iso && Date.now() - Date.parse(iso) < days * DAY;
const SEEN: Record<string, number> = { today: 1, "7d": 7, "30d": 30 };
const FIRST: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 };

export const VIEWS = [
  ["all", "common.all"], ["new", "console.contacts.view.new"], ["verified", "console.contacts.view.verified"], ["dup", "console.contacts.view.dup"],
] as const;
// 문의 상태 빠른 보기(open, waiting)는 시안 LeadList 에서 빠졌다. 옛 주소(?view=open)는 계속 걸러지도록 viewMatch 에는 남긴다

// opt.limit: 돌려줄 행 수(기본 300). 거르기와 건수는 워크스페이스 전체를 읽어서 한다
// 콘솔 목록, MCP, 발송 대상은 DB 함수(contacts_page, send_pick)를 쓴다. contactsIndex 는 시험이 판정을 비교하는 기준으로만 남았다
// ponytail: 표마다 1000줄씩 끝까지 읽는다. 화면에서는 부르지 않는다
// 회원 ID(external_id) 일부 일치, 대소문자 무시. q 는 소문자로 들어온다.
export const memberIdMatches = (ext: string | null | undefined, q: string) => !!ext && ext.toLowerCase().includes(q);

export async function contactsIndex(ctx: ConsoleCtx, f: ContactQuery, opt: { limit?: number; offset?: number } = {}) {
  // 가져오기 조건: import_contacts 에 이어진 고객만 DB 에서 고른다(id 1만 개는 주소에 못 싣는다). uuid 가 아니면 없는 id 로 본다
  const imp = f.imp === undefined ? null : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(f.imp) ? f.imp : "00000000-0000-0000-0000-000000000000";
  const contacts = await readAll<{ id: string; name: string | null; external_id: string | null; source: string; created_at: string; last_seen_at: string | null; avatar_animal: string | null; avatar_color: string | null; locked_at: string | null; draft: boolean; import_id: string | null; import_contacts?: unknown }>(() => {
    const q = db().from("contacts").select(`id,name,external_id,source,import_id,created_at,last_seen_at,avatar_animal,avatar_color,locked_at,draft${imp ? ",import_contacts!inner(import_id)" : ""}`).eq("workspace_id", ctx.workspace.id)
      .is("merged_into", null).is("deleted_at", null);
    return imp ? q.eq("import_contacts.import_id", imp) : q;
  }, ["id"]);
  const cs = await contactScope(ctx);
  if (cs) contacts.splice(0, contacts.length, ...contacts.filter((c) => cs.has(c.id)));
  const live = new Set(contacts.filter((c) => !c.locked_at).map((c) => c.id)); // 잠긴 고객의 연락처는 읽지 않는다(같은 고객 후보에도 안 들어간다)
  const mem = must(await db().from("memberships").select("contact_columns").eq("workspace_id", ctx.workspace.id).eq("account_id", ctx.account.id).maybeSingle()) as { contact_columns: string[] | null } | null;
  const condIds = Object.keys(f.fields ?? {});
  const [tagList, defs] = await Promise.all([listTags(ctx.workspace.id), listFieldDefs(ctx.workspace.id)]);
  const columns = defs.filter((d) => mem?.contact_columns?.includes(d.id)); // 지워진 필드는 빠지고 필드 순서를 따른다
  const valIds = [...new Set([...condIds, ...columns.map((d) => d.id)])];
  const [tagRows, valRows] = await Promise.all([
    readAll<{ contact_id: string; tag_id: string }>(() => db().from("contact_tag_links").select("contact_id,tag_id").eq("workspace_id", ctx.workspace.id), ["contact_id", "tag_id"]),
    valIds.length ? readAll<{ contact_id: string; field_id: string; value: string }>(() => db().from("contact_field_values").select("contact_id,field_id,value").eq("workspace_id", ctx.workspace.id).in("field_id", valIds), ["contact_id", "field_id"]) : [],
  ]);
  const tagMap = tagsByContact(tagRows, tagList), valMap = valuesByContact(valRows);
  const conds = defs.filter((d) => f.fields?.[d.id]);
  const [identRows, convs, siteRows] = await Promise.all([
    readAll<{ contact_id: string; kind: string; value: string; verified_at: string | null }>(() => db().from("contact_identities").select("contact_id,kind,value,verified_at").eq("workspace_id", ctx.workspace.id), ["id"]),
    convsOf(ctx),
    readAll<{ contact_id: string; widget_id: string }>(() => db().from("contact_sites").select("contact_id,widget_id").eq("workspace_id", ctx.workspace.id), ["contact_id", "widget_id"]),
  ]);
  const siteMap = new Map<string, string[]>();
  for (const r of siteRows) siteMap.set(r.contact_id, [...(siteMap.get(r.contact_id) ?? []), r.widget_id]);
  const pii = ctx.can("contact.pii.read");
  const ids = identityMap(identRows.filter((r) => live.has(r.contact_id)), pii);
  const dups = duplicateIds(identRows.filter((r) => live.has(r.contact_id)));
  // 센드 메일 받기 상태(받음, 거부, 반송). 센드를 켠 워크스페이스에서만 읽는다(끄면 이 조건도 없다)
  const mailState = new Map<string, "on" | "off" | "bounced">();
  if (servicesOn(ctx.workspace.settings).send) {
    const [offRows, bounceRows] = await Promise.all([
      readAll<{ id: string }>(() => db().from("contacts").select("id").eq("workspace_id", ctx.workspace.id).not("send_mail_off_at", "is", null), ["id"]),
      readAll<{ contact_id: string; bounced_at: string | null }>(() => db().from("contact_identities").select("contact_id,bounced_at").eq("workspace_id", ctx.workspace.id).eq("kind", "email"), ["id"]),
    ]);
    const off = new Set(offRows.map((r) => r.id));
    const good = new Set(bounceRows.filter((r) => !r.bounced_at).map((r) => r.contact_id)), bad = new Set(bounceRows.filter((r) => r.bounced_at).map((r) => r.contact_id));
    for (const id of live) mailState.set(id, off.has(id) ? "off" : bad.has(id) && !good.has(id) ? "bounced" : "on");
  }

  // 동의 조건: 항목 하나의 consents 와 문구 버전을 읽는다(조건이 있을 때만)
  let consentFacts: ConsentFacts | null = null;
  if (f.consent) {
    const wsId = ctx.workspace.id, itemId = f.consent.item;
    const [itemRows, textRows, cRows] = await Promise.all([
      must(await db().from("consent_items").select("template_key").eq("workspace_id", wsId).eq("id", itemId).limit(1)) as { template_key: string | null }[],
      must(await db().from("consent_texts").select("id,version,effective_on,seq").eq("workspace_id", wsId).eq("item_id", itemId).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false })) as { id: string; version: string }[],
      readAll<{ contact_id: string; status: "granted" | "withdrawn"; text_id: string | null }>(() => db().from("consents").select("contact_id,status,text_id").eq("workspace_id", wsId).eq("item_id", itemId), ["contact_id"]),
    ]);
    const byContact = new Map(cRows.map((r) => [r.contact_id, r]));
    consentFacts = {
      channelOfItem: itemRows[0]?.template_key ? CHANNEL_OF[itemRows[0].template_key] ?? null : null,
      latestTextId: textRows[0]?.id ?? null, versionOfText: new Map(textRows.map((x) => [x.id, x.version])),
      rowOf: (id) => byContact.get(id),
      flagged: new Set([...(await consentDue(wsId, [itemId])).keys()].map((k) => k.split(":")[0])),
    };
  }

  // 임시 고객(draft)은 기본에서 뺀다. 포함하면 rows, matched, facet 에만 들어가고 total 과 빠른 보기 숫자는 일반 고객만 센다
  const convMap = new Map<string, Conv[]>();
  for (const x of convs) { const l = convMap.get(x.contact_id); if (l) l.push(x); else convMap.set(x.contact_id, [x]); }
  let pool: ContactRow[] = contacts.map(({ locked_at, import_id, import_contacts, ...c0 }) => {
    const c = { ...c0, source: c0.source !== "channeltalk" && import_id ? "import" : c0.source }; // 가져오기로 만든 고객은 source 가 quiry 라서 import_id 로 가른다
    const ag = { ...aggregate(c, convMap.get(c.id) ?? []), sites: siteMap.get(c.id) ?? [] };
    return locked_at
      ? lockedRow(ctx, c, ag)
      : { ...c, label: labelOf(c.name, ids.get(c.id), ctx.locale), identities: ids.get(c.id) ?? [], tags: tagMap.get(c.id) ?? [], fields: valMap.get(c.id), ...ag };
  });
  let all = pool.filter((r) => !r.draft);
  let draftRows = pool.filter((r) => r.draft);

  // 검색: 이름, 연락처와 회원 ID(열람 권한이 있을 때), 문의 내용
  const q = f.q?.trim().toLowerCase();
  if (q) {
    const byMsg = await messageMatches(ctx, q);
    const pii = ctx.can("contact.pii.read");
    const extById = new Map(contacts.map((c) => [c.id, c.external_id]));
    const hit = (r: ContactRow) => !r.locked && ((r.name ?? "").toLowerCase().includes(q) || (pii && memberIdMatches(extById.get(r.id), q)) || (pii && r.identities.some((i) => identityMatches(i.kind, i.value, q))) || byMsg.has(r.id));
    all = all.filter(hit); draftRows = draftRows.filter(hit); // 임시 고객은 이름, 연락처가 없어 문의 내용으로만 걸린다
  }

  const viewMatch: Record<string, (r: ContactRow) => boolean> = {
    all: () => true,
    open: (r) => r.open > 0,
    waiting: (r) => !!r.waitingSince,
    new: (r) => within(r.firstSeen, 7),
    verified: (r) => r.identities.some((i) => !!i.verified_at),
    dup: (r) => dups.has(r.id),
  };
  const viewCounts = Object.fromEntries(Object.keys(viewMatch).map((k) => [k, all.filter(viewMatch[k]).length])) as Record<string, number>;

  // 필터 하나씩: 각 묶음의 건수는 그 묶음을 뺀 나머지 조건으로 센다
  const tests: Record<string, (r: ContactRow) => boolean> = {
    view: viewMatch[f.view ?? "all"] ?? viewMatch.all,
    sites: (r) => !f.sites?.length || r.sites.some((s) => f.sites!.includes(s)),
    status: (r) => !f.status?.length || f.status.some((s) =>
      s === "open" ? r.open > 0 : s === "waiting" ? !!r.waitingSince : s === "snoozed" ? r.snoozed > 0 : s === "closed" ? r.total > 0 && r.open + r.snoozed === 0 : s === "none" ? r.total === 0 : false),
    who: (r) => !f.who?.length || r.assignees.some((a) => f.who!.includes(a)),
    seen: (r) => !f.seen || !SEEN[f.seen] || within(r.last_seen_at, SEEN[f.seen]),
    contact: (r) => !f.contact?.length || f.contact.every((k) =>
      k === "email" ? r.identities.some((i) => i.kind === "email") : k === "phone" ? r.identities.some((i) => i.kind !== "email") : k === "verified" ? r.identities.some((i) => !!i.verified_at) : true),
    tags: (r) => !f.tags?.length || (f.tagAll ? f.tags.every((id) => r.tags.some((x) => x.id === id)) : r.tags.some((x) => f.tags!.includes(x.id))),
    fields: (r) => conds.every((d) => fieldMatch(d, f.fields![d.id], valMap.get(r.id)?.[d.id])),
    src: (r) => !f.src?.length || f.src.includes(r.source === "channeltalk" || r.source === "import" ? r.source : "widget"),
    first: (r) => !f.first || !FIRST[f.first] || within(r.firstSeen, FIRST[f.first]),
    sendMail: (r) => !f.sendMail?.length || f.sendMail.includes(mailState.get(r.id) ?? "on"),
    consent: (r) => !f.consent || !consentFacts || consentMatch(f.consent, consentFacts, r),
  };
  // 잠긴 고객은 숨긴 값(상태, 담당, 접속, 연락처, 유입)이 필요한 필터가 걸리면 빠진다. 사이트, 처음 방문, 빠른 보기만 통과한다
  const active: Record<string, boolean> = { status: !!f.status?.length, who: !!f.who?.length, seen: !!f.seen && !!SEEN[f.seen], contact: !!f.contact?.length, src: !!f.src?.length, sendMail: !!f.sendMail?.length, consent: !!f.consent, tags: !!f.tags?.length, fields: conds.length > 0 };
  const pass = (r: ContactRow, skip?: string) => Object.entries(tests).every(([k, t]) => k === skip || (r.locked && k in active ? !active[k] : t(r)));
  const shown = f.drafts ? [...all, ...draftRows] : all;
  const rows = shown.filter((r) => pass(r));
  const facet = (key: string, test: (r: ContactRow) => boolean) => shown.filter((r) => (!r.locked || key === "sites") && pass(r, key) && test(r)).length;

  // 동의 상태 묶음의 건수: 상태 조건만 뺀 나머지로 센다
  const consentCounts = {} as Record<ConsentStatus, number>;
  if (f.consent && consentFacts) {
    const base = shown.filter((r) => !r.locked && pass(r, "consent"));
    for (const st of CONSENT_STATUSES) consentCounts[st] = base.filter((r) => consentMatch({ ...f.consent!, statuses: [st] }, consentFacts!, r)).length;
  }

  const sort = f.sort ?? "seen";
  const t = (s: string | null) => (s ? Date.parse(s) : 0);
  const seenAt = (r: ContactRow) => t(r.locked ? r.created_at : r.last_seen_at); // 잠긴 고객은 값을 숨겨 처음 온 시각으로 자리를 잡는다
  rows.sort((a, b) =>
    sort === "conv" ? (b.locked ? t(b.created_at) : t(b.lastConvAt)) - (a.locked ? t(a.created_at) : t(a.lastConvAt))
      : sort === "first" ? t(b.firstSeen) - t(a.firstSeen)
        : sort === "name" ? a.label.localeCompare(b.label, INTL_LOCALE[ctx.locale])
          : seenAt(b) - seenAt(a));

  const shownRows = rows.slice(opt.offset ?? 0, (opt.offset ?? 0) + (opt.limit ?? 300));
  return { rows: shownRows, total: all.length, draftCount: draftRows.length, matched: rows.length, viewCounts, facet, tagList, fieldDefs: defs, columns, mailState, consentCounts };
}

export type ContactFacets = {
  sites: Record<string, number>; tags: Record<string, number>; who: Record<string, number>; status: Record<string, number>;
  contact: Record<string, number>; sendMail: Record<string, number>; src: Record<string, number>; seen: Record<string, number>;
};
type PageAgg = Pick<ContactRow, "id" | "total" | "open" | "snoozed" | "closed" | "lastConvAt" | "waitingSince" | "firstSeen" | "sites" | "assignees">;

// DB 함수(contacts_page)에 넘길 인자. 권한 판정은 여기서 하고 결과만 넘긴다. 발송 대상(send_pick)도 이 인자를 쓴다
export async function pageParams(ctx: ConsoleCtx, f: ContactQuery, defsP: Promise<FieldDef[]> = listFieldDefs(ctx.workspace.id)) {
  const [cscope, scope, defs] = await Promise.all([contactSiteIds(ctx), canReadAny(ctx) ? convScope(ctx) : null, defsP]);
  const pii = ctx.can("contact.pii.read");
  const q = f.q?.trim().toLowerCase();
  const now = Date.now();
  const ago = (days: number | undefined) => (days ? new Date(now - days * DAY).toISOString() : null);
  const flagged = f.consent ? [...new Set([...(await consentDue(ctx.workspace.id, [f.consent.item])).keys()].map((k) => k.split(":")[0]))] : [];
  return {
    contact_sites: cscope, conv: scope?.db ?? null, account: ctx.account.id, pii, send: servicesOn(ctx.workspace.settings).send,
    // 가져오기 조건: uuid 가 아니면 없는 id 로 본다
    imp: f.imp === undefined ? null : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(f.imp) ? f.imp : "00000000-0000-0000-0000-000000000000",
    q: q ?? null, phone: q ? phoneNeedle(q) : null,
    msg_like: q && scope ? `%${q.replace(/[%,()]/g, "").replace(/\*/g, "%")}%` : null, // PostgREST 의 ilike 처럼 * 는 % 다
    view: f.view ?? "all", sites: f.sites ?? [], status: f.status ?? [], who: f.who ?? [], contact: f.contact ?? [], src: f.src ?? [], send_mail: f.sendMail ?? [],
    tags: f.tags ?? [], tag_all: !!f.tagAll,
    fields: defs.filter((d) => f.fields?.[d.id]).map((d) => { const v = f.fields![d.id]; const [a, b] = v.includes("..") ? v.split("..") : [v, v]; return { id: d.id, kind: d.kind, v, a, b }; }),
    seen_after: ago(f.seen ? SEEN[f.seen] : undefined), first_after: ago(f.first ? FIRST[f.first] : undefined), new_after: ago(7),
    consent: f.consent ?? null, consent_flagged: flagged, drafts: !!f.drafts, sort: f.sort ?? "seen", locale: ctx.locale, unnamed: tr(ctx.locale, "console.common.unnamedCustomer"),
  };
}

// 고객 목록 한 쪽. 거르기, 정렬, 쪽 넘기기, 건수는 DB 함수(contacts_page)가 하고, 여기서는 화면에 보일 고객의 연락처, 태그, 필드 값만 읽는다.
// 권한 판정은 여기서 하고 결과만 넘긴다. 거르기 규칙을 바꾸면 contactsIndex 와 함수를 함께 바꾼다.
export async function contactsPage(ctx: ConsoleCtx, f: ContactQuery, opt: { limit?: number; offset?: number; activity?: boolean } = {}) {
  const wsId = ctx.workspace.id;
  const pii = ctx.can("contact.pii.read");
  const defsP = listFieldDefs(wsId);
  const [params, mem, tagList, defs] = await Promise.all([
    pageParams(ctx, f, defsP),
    db().from("memberships").select("contact_columns").eq("workspace_id", wsId).eq("account_id", ctx.account.id).maybeSingle().then((r) => must(r) as { contact_columns: string[] | null } | null),
    listTags(wsId),
    defsP,
  ]);
  const columns = defs.filter((d) => mem?.contact_columns?.includes(d.id));
  const conds = defs.filter((d) => f.fields?.[d.id]);
  const res = await rpc<{
    rows: PageAgg[]; matched: number; total: number; draftCount: number; viewCounts: Record<string, number>; facets: ContactFacets;
    consentCounts: Record<ConsentStatus, number>; consentGranted: Record<string, number>;
  }>("contacts_page", { p_ws: wsId, p: { ...params, offset: opt.offset ?? 0, limit: opt.limit ?? 300 } });

  const ids = res.rows.map((r) => r.id);
  const contacts = await readIn<{ id: string; name: string | null; external_id: string | null; source: string; created_at: string; last_seen_at: string | null; avatar_animal: string | null; avatar_color: string | null; locked_at: string | null; draft: boolean; import_id: string | null }>(ids,
    (p) => db().from("contacts").select("id,name,external_id,source,import_id,created_at,last_seen_at,avatar_animal,avatar_color,locked_at,draft").eq("workspace_id", wsId).in("id", p), ["id"]);
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const live = contacts.filter((c) => !c.locked_at).map((c) => c.id); // 잠긴 고객의 연락처는 읽지 않는다
  const valIds = [...new Set([...conds, ...columns].map((d) => d.id))];
  const [identRows, tagRows, valRows] = await Promise.all([
    readIn<IdentRow>(live, (p) => db().from("contact_identities").select("contact_id,kind,value,verified_at").eq("workspace_id", wsId).in("contact_id", p), ["id"]),
    readIn<{ contact_id: string; tag_id: string }>(live, (p) => db().from("contact_tag_links").select("contact_id,tag_id").eq("workspace_id", wsId).in("contact_id", p), ["contact_id", "tag_id"]),
    valIds.length ? readIn<{ contact_id: string; field_id: string; value: string }>(live, (p) => db().from("contact_field_values").select("contact_id,field_id,value").eq("workspace_id", wsId).in("contact_id", p).in("field_id", valIds), ["contact_id", "field_id"]) : [],
  ]);
  const idMap = identityMap(identRows, pii), tagMap = tagsByContact(tagRows, tagList), valMap = valuesByContact(valRows);

  const rows: ContactRow[] = res.rows.flatMap((ag) => {
    const found = byId.get(ag.id);
    if (!found) return []; // 두 조회 사이에 지워진 고객
    const { locked_at, import_id, ...c0 } = found;
    const c = { ...c0, source: c0.source !== "channeltalk" && import_id ? "import" : c0.source };
    return [locked_at
      ? lockedRow(ctx, c, ag)
      : { ...c, label: labelOf(c.name, idMap.get(c.id), ctx.locale), identities: idMap.get(c.id) ?? [], tags: tagMap.get(c.id) ?? [], fields: valMap.get(c.id), ...ag }];
  });
  const acts = opt.activity ? await latestActivities(ctx, rows) : new Map<string, ListAct>();
  return { ...res, rows, acts, tagList, fieldDefs: defs, columns };
}

// 목록 최근 활동: 고객별로 가장 최근 하나(문의, 설문, 링크, 발송). 서비스마다 워크스페이스 단위로 한 번씩만 읽어 조회 수가 고객 수와 무관하다.
// 켜지 않은 서비스(servicesOn)는 읽지 않는다. 고객 상세 활동과 같은 테이블이다(form_responses, contact.attributed, send_recipients).
// ponytail: 서비스마다 최근 5000건만 훑는다. 그보다 오래된 활동만 있는 고객은 문의 활동으로 대체되거나 비어 보인다. 커지면 고객 id 묶음 조회로 바꾼다
export type ListAct = { svc: "inquiry" | "form" | "link" | "send"; text: string; at: string };
// ponytail: 서비스마다 최근 1000건(DB 가 한 번에 주는 상한)만 본다. 그보다 오래된 활동만 있는 고객은 마지막 활동이 빠진다. 필요해지면 DB 함수로 고객별 최신 1건을 읽는다
const ACT_SCAN = 1000;
async function latestActivities(ctx: ConsoleCtx, rows: ContactRow[]) {
  const L = ctx.locale, ws = ctx.workspace.id, on = servicesOn(ctx.workspace.settings);
  const want = new Set(rows.filter((r) => !r.locked).map((r) => r.id));
  const best = new Map<string, ListAct>();
  const put = (id: string, a: ListAct) => { if (want.has(id) && Date.parse(a.at) > Date.parse(best.get(id)?.at ?? "1970-01-01")) best.set(id, a); };
  const firstPer = <T extends { contact_id: string }>(list: T[], fn: (r: T) => ListAct | null) => { const seen = new Set<string>(); for (const r of list) { if (seen.has(r.contact_id)) continue; seen.add(r.contact_id); const a = fn(r); if (a) put(r.contact_id, a); } };
  for (const r of rows) {
    if (r.locked || r.total === 0 || !r.lastConvAt) continue;
    const text = r.waitingSince ? tr(L, "console.contacts.waitingFor", { duration: fmtDuration(Date.now() - Date.parse(r.waitingSince), L) }) : r.open + r.snoozed > 0 ? tn(L, "console.contacts.openCount", r.open + r.snoozed) : tr(L, "console.contacts.allClosed");
    put(r.id, { svc: "inquiry", text, at: r.lastConvAt });
  }
  await Promise.all([
    on.form && (async () => {
      const l = must(await db().from("form_responses").select("contact_id,submitted_at").eq("workspace_id", ws).eq("draft", false).not("submitted_at", "is", null).not("contact_id", "is", null).order("submitted_at", { ascending: false }).limit(ACT_SCAN)) as { contact_id: string; submitted_at: string }[];
      firstPer(l, (r) => ({ svc: "form", text: tr(L, "console.contacts.act.form"), at: r.submitted_at }));
    })(),
    on.link && (async () => {
      const l = must(await db().from("events").select("aggregate_id,created_at,payload").eq("workspace_id", ws).eq("type", "contact.attributed").order("created_at", { ascending: false }).limit(ACT_SCAN)) as { aggregate_id: string; created_at: string; payload: { clicked_at?: string } | null }[];
      firstPer(l.map((e) => ({ contact_id: e.aggregate_id, at: e.payload?.clicked_at || e.created_at })), (r) => ({ svc: "link", text: tr(L, "console.contacts.act.link"), at: r.at }));
    })(),
    on.send && (async () => {
      try {
        const l = must(await db().from("send_recipients").select("contact_id,sent_at,opened_at,clicked_at,bounced_at").eq("workspace_id", ws).eq("status", "sent").not("sent_at", "is", null).order("sent_at", { ascending: false }).limit(ACT_SCAN)) as { contact_id: string; sent_at: string; opened_at: string | null; clicked_at: string | null; bounced_at: string | null }[];
        firstPer(l, (r) => ({ svc: "send", text: tr(L, `console.contacts.act.${r.bounced_at ? "bounced" : r.clicked_at ? "clicked" : r.opened_at ? "opened" : "sent"}`), at: r.sent_at }));
      } catch { /* 센드 테이블이 아직 없다 */ }
    })(),
  ]);
  return best;
}

// ---------- 고객 상세 ----------

export type ConvCard = {
  id: string; status: string; title: string; preview: string | null; previewMine: boolean; site: SiteRef | null;
  assignee: string | null; assigneeId: string | null; messages: number; at: string; created_at: string; page_url: string | null;
  bodies: string[]; // 검색용: 메시지 본문과 첨부 파일 이름(화면에는 안 내린다)
};
// 활동이 속한 서비스(필터용): 고객 자체 기록 / 문의 / 설문 / 링크 / 센드
export type ActSvc = "lead" | "inquiry" | "form" | "link" | "send";
export const ACT_SVCS: readonly ActSvc[] = ["lead", "inquiry", "form", "link", "send"];
export type Activity = {
  at: string; kind: "start" | "reply" | "notice" | "status" | "assign" | "identity" | "merge" | "edit" | "tag" | "field" | "link" | "form"; svc?: ActSvc; text: string; sub?: string;
  who?: string; // "contact" | "auto" | 멤버 계정 id (필터용)
  siteId?: string | null; // 문의 사이트(필터용)
  link?: LinkActivity; // 링크로 들어옴(quiry link). 카드 값은 link 에서 그때그때 읽은 것
};
// 활동 종류 묶음(필터): 문의 / 담당자 변경 / 연락처 / 알림 / 고객 메모 / 태그와 필드 값 / 링크로 들어옴
export const ACT_GROUP: Record<Activity["kind"], "conv" | "assign" | "contact" | "notice" | "memo" | "tag" | "link" | "form"> = {
  start: "conv", reply: "conv", status: "conv", assign: "assign", identity: "contact", merge: "contact", notice: "notice", edit: "memo", tag: "tag", field: "tag", link: "link", form: "form",
};
const SVC_OF: Record<Activity["kind"], ActSvc> = {
  start: "inquiry", reply: "inquiry", status: "inquiry", assign: "inquiry", notice: "inquiry", identity: "lead", merge: "lead", edit: "lead", tag: "lead", field: "lead", link: "link", form: "form",
};

// 고객이 답변 알림을 끈 경로(이벤트 payload.via 와 표의 via)의 문구 키
export const NOTIFY_VIA: Record<string, string> = {
  mail_link: "console.contactDetail.notify.viaMail", sms_link: "console.contactDetail.notify.viaSms", widget: "console.contactDetail.notify.viaWidget",
};

export type ContactNotify = {
  email: { on: boolean; at: string | null; via: string | null } | null;
  sms: { on: boolean; at: string | null; via: string | null } | null;
  convs: { id: string; title: string | null; via: string; at: string }[];
};
// 고객 상세의 "문의 답변 알림" 칸. 연락처가 끈 채널(범위 모든 문의)과 끈 문의(범위 이 문의만). 제목은 멤버가 볼 수 있는 문의에만 붙인다
export async function contactNotify(ctx: ConsoleCtx, contactId: string): Promise<ContactNotify> {
  const ws = ctx.workspace.id;
  const [ids, offs] = await Promise.all([
    must(await db().from("contact_identities").select("kind,notify,notify_off_at,notify_off_via").eq("workspace_id", ws).eq("contact_id", contactId)) as
      { kind: string; notify: boolean; notify_off_at: string | null; notify_off_via: string | null }[],
    must(await db().from("conversation_notify_off").select("conversation_id,via,created_at").eq("workspace_id", ws).eq("contact_id", contactId).order("created_at", { ascending: false }).limit(20)) as
      { conversation_id: string; via: string; created_at: string }[],
  ]);
  const chan = (kind: string) => {
    const rows = ids.filter((i) => i.kind === kind);
    if (!rows.length) return null;
    const on = rows.some((r) => r.notify), off = rows.filter((r) => !r.notify).sort((a, b) => String(b.notify_off_at).localeCompare(String(a.notify_off_at)))[0];
    return { on, at: on ? null : off?.notify_off_at ?? null, via: on ? null : off?.notify_off_via ?? null };
  };
  let titles = new Map<string, string>();
  if (offs.length && canReadAny(ctx)) {
    const scope = await convScope(ctx);
    const ok = must(await scope.apply(db().from("conversations").select("id")).eq("workspace_id", ws).in("id", offs.map((o) => o.conversation_id))) as { id: string }[];
    if (ok.length) {
      const ms = must(await db().from("messages").select("conversation_id,body").in("conversation_id", ok.map((c) => c.id)).eq("sender_type", "contact").eq("kind", "message").order("created_at").limit(500)) as { conversation_id: string; body: string }[];
      titles = new Map();
      for (const m of ms) if (!titles.has(m.conversation_id)) titles.set(m.conversation_id, String(m.body ?? "").split("\n")[0].slice(0, 80));
    }
  }
  return { email: chan("email"), sms: chan("phone"), convs: offs.map((o) => ({ id: o.conversation_id, title: titles.get(o.conversation_id) ?? null, via: o.via, at: o.created_at })) };
}

export async function contactOverview(ctx: ConsoleCtx, contactId: string, nameOf: (id: string | null) => string | null) {
  const scope = await convScope(ctx);
  const convs = must(await (() => {
    const q = scope.apply(db().from("conversations").select("id,status,widget_id,assignee_account_id,last_message_at,last_message_preview,last_message_sender,created_at,page_url"))
      .eq("workspace_id", ctx.workspace.id).eq("contact_id", contactId).order("last_message_at", { ascending: false }).limit(200);
    return canReadAny(ctx) ? q : q.limit(0);
  })()) as (Conv & { last_message_preview: string | null; page_url: string | null })[];
  const convIds = convs.map((c) => c.id);
  const [sites, msgs, notices, events] = await Promise.all([
    sitesOf(ctx),
    readIn<{ conversation_id: string; sender_type: string; sender_account_id: string | null; kind: string; body: string; created_at: string; attachments: { name?: string }[] | null }>(convIds,
      (p) => db().from("messages").select("conversation_id,sender_type,sender_account_id,kind,body,created_at,attachments").in("conversation_id", p), ["created_at", "id"])
      .then((r) => r.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))),
    readIn<{ conversation_id: string; deliveries: { status: string; sent_at: string | null; channel_adapters: { kind: string } | null }[] }>(convIds,
      (p) => db().from("notifications").select("conversation_id,deliveries(status,sent_at,channel_adapters(kind))").eq("audience", "contact").in("conversation_id", p), ["id"]),
    Promise.all(parts([contactId, ...convIds]).map(async (p) => must(await db().from("events").select("type,aggregate_id,actor,payload,created_at").eq("workspace_id", ctx.workspace.id)
      .in("aggregate_id", p).order("created_at", { ascending: false }).limit(300)) as { type: string; aggregate_id: string; actor: Record<string, unknown> | null; payload: Record<string, unknown> | null; created_at: string }[]))
      .then((r) => r.flat().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 300)),
  ]);
  const siteOf = new Map(sites.map((s) => [s.id, s]));
  const L = ctx.locale;
  const memberName = tr(L, "console.common.memberFallback");

  // 문의 카드: 제목은 고객의 첫 메시지
  const cards: ConvCard[] = convs.map((c) => {
    const ms = msgs.filter((m) => m.conversation_id === c.id && m.kind === "message");
    const first = ms.find((m) => m.sender_type === "contact") ?? ms.find(isAgentReply);
    return {
      id: c.id, status: c.status, title: (first?.body ?? c.last_message_preview ?? "").split("\n")[0].slice(0, 80) || tr(L, "console.common.noContent"),
      preview: c.last_message_preview, previewMine: c.last_message_sender === "operator", site: c.widget_id ? siteOf.get(c.widget_id) ?? null : null,
      assignee: nameOf(c.assignee_account_id), assigneeId: c.assignee_account_id, messages: ms.length,
      bodies: [...ms.map((m) => m.body), ...ms.flatMap((m) => (m.attachments ?? []).map((a) => a.name ?? ""))].filter(Boolean), at: c.last_message_at, created_at: c.created_at, page_url: c.page_url,
    };
  });
  const order = (s: string) => (s === "open" ? 0 : s === "snoozed" ? 1 : 2);
  cards.sort((a, b) => order(a.status) - order(b.status) || Date.parse(b.at) - Date.parse(a.at));

  // 첫 응답: 문의마다 고객 첫 메시지에서 멤버 첫 답장까지
  const gaps: number[] = [];
  for (const id of convIds) {
    const ms = msgs.filter((m) => m.conversation_id === id && m.kind === "message");
    const g = firstReplyGap(ms);
    if (g !== null) gaps.push(g);
  }
  // 알림 1건(같은 답장으로 나간 것)을 한 항목으로 묶고, 보낸 수단을 나열한다
  const KIND_KEY: Record<string, string> = { email: "email", sms: "sms", web_push: "webPush", webhook: "webhook" };
  const sent = notices.flatMap((n) => {
    const ds = n.deliveries.filter((d) => d.status === "sent" && d.sent_at).map((d) => ({ at: d.sent_at!, kind: d.channel_adapters?.kind ?? "email" })).sort((a, b) => a.at.localeCompare(b.at));
    return ds.length ? [{ conversation_id: n.conversation_id, at: ds[0].at, kinds: [...new Set(ds.map((d) => d.kind))] }] : [];
  });

  // 활동
  const act: Activity[] = [];
  const siteByConv = new Map(convs.map((c) => [c.id, c.widget_id]));
  for (const c of convs) {
    const site = c.widget_id ? siteOf.get(c.widget_id)?.name : null;
    act.push({ at: c.created_at, kind: "start", text: site ? tr(L, "console.contactDetail.activity.startedOn", { site }) : tr(L, "console.contactDetail.activity.started"), sub: pathOf(c.page_url) ?? undefined, who: "contact", siteId: c.widget_id });
  }
  for (const id of convIds) {
    const o0 = msgs.find((m) => m.conversation_id === id && isAgentReply(m) && m.kind === "message");
    if (o0) act.push({ at: o0.created_at, kind: "reply", text: tr(L, "console.contactDetail.activity.firstReply", { name: nameOf(o0.sender_account_id) ?? memberName }), who: o0.sender_account_id ?? "auto", siteId: siteByConv.get(id) ?? null });
  }
  for (const s of sent) act.push({ at: s.at, kind: "notice", text: tr(L, "console.contactDetail.activity.replyNotice", { kinds: s.kinds.map((k) => tr(L, `console.conversation.noticeKind.${KIND_KEY[k] ?? "email"}`)).join(", ") }), who: "auto", siteId: siteByConv.get(s.conversation_id) ?? null });
  const STATUS_EV: Record<string, string> = { "conversation.closed": tr(L, "console.contactDetail.activity.closed"), "conversation.snoozed": tr(L, "console.contactDetail.activity.snoozed"), "conversation.reopened": tr(L, "console.contactDetail.activity.reopened") };
  for (const e of events) {
    const who = e.actor?.type === "operator" && typeof e.actor.id === "string" ? nameOf(e.actor.id) : null;
    const wid = e.actor?.type === "operator" && typeof e.actor.id === "string" ? e.actor.id : "auto", sid = siteByConv.get(e.aggregate_id) ?? null;
    if (STATUS_EV[e.type]) act.push({ at: e.created_at, kind: "status", text: who ? tr(L, "crm.activity.statusBy", { name: who, status: STATUS_EV[e.type] }) : STATUS_EV[e.type], who: wid, siteId: sid });
    else if (e.type === "conversation.assigned") act.push({ at: e.created_at, kind: "assign", text: typeof e.payload?.assignee_account_id === "string" ? tr(L, "console.contactDetail.activity.assignedTo", { name: nameOf(e.payload.assignee_account_id as string) ?? memberName }) : tr(L, "console.contactDetail.activity.assigned"), who: wid, siteId: sid });
    else if (e.type === "contact.identified") act.push({ at: e.created_at, kind: "identity", text: tr(L, e.payload?.kind === "email" ? (e.payload?.verified ? "console.contactDetail.activity.emailVerified" : "console.contactDetail.activity.emailLeft") : (e.payload?.verified ? "console.contactDetail.activity.mobileVerified" : "console.contactDetail.activity.mobileLeft")), who: wid, siteId: sid });
    else if (e.type === "conversation.notify_off" || e.type === "conversation.notify_on" || e.type === "contact.notify_off" || e.type === "contact.notify_on") {
      // 고객이 답변 알림을 끄거나 다시 켠 기록. 문의 하나(conversation.*)와 채널 전체(contact.*, payload.channel)
      const on = e.type.endsWith("_on"), via = tr(L, NOTIFY_VIA[String(e.payload?.via)] ?? NOTIFY_VIA.widget);
      const text = e.type.startsWith("conversation.")
        ? tr(L, on ? "console.contactDetail.activity.notifyOnConv" : "console.contactDetail.activity.notifyOffConv", { via })
        : tr(L, on ? "console.contactDetail.activity.notifyOnAll" : "console.contactDetail.activity.notifyOffAll", { via, channel: tr(L, e.payload?.channel === "sms" ? "console.contactDetail.activity.notifyChannelSms" : "console.contactDetail.activity.notifyChannelEmail") });
      act.push({ at: e.created_at, kind: "notice", text, who: "contact", siteId: sid });
    }
    else if (e.type === "contact.merged") act.push({ at: e.created_at, kind: "merge", text: tr(L, "console.contactDetail.activity.merged"), who: wid, siteId: sid });
    else if (e.type === "contact.tags_changed" || e.type === "contact.fields_changed") {
      const names = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => String((x as { name?: unknown }).name ?? "")).filter(Boolean).join(", ");
      const parts = e.type === "contact.tags_changed"
        ? [names(e.payload?.added) && tr(L, "console.contactDetail.activity.tagAdded", { tags: names(e.payload?.added) }), names(e.payload?.removed) && tr(L, "console.contactDetail.activity.tagRemoved", { tags: names(e.payload?.removed) })]
        : (Array.isArray(e.payload?.changes) ? e.payload.changes as { name?: string; after?: string | null }[] : []).map((c) => c.after == null
          ? tr(L, "console.contactDetail.activity.fieldCleared", { field: String(c.name ?? "") }) : tr(L, "console.contactDetail.activity.fieldChanged", { field: String(c.name ?? ""), value: c.after }));
      const text = parts.filter(Boolean).join(" · ");
      if (text) act.push({ at: e.created_at, kind: e.type === "contact.tags_changed" ? "tag" : "field", text: who ? tr(L, "console.contactDetail.activity.by", { name: who, text }) : text, who: wid, siteId: sid });
    }
    // 태그와 필드 값을 바꾸면 같은 트랜잭션에서 contact.updated 도 남는다(웹훅용). 활동에는 위 한 줄만 보인다
    else if (e.type === "contact.updated" && !events.some((o) => (o.type === "contact.tags_changed" || o.type === "contact.fields_changed") && o.aggregate_id === e.aggregate_id && o.created_at === e.created_at)) act.push({ at: e.created_at, kind: "edit", text: who ? tr(L, "console.contactDetail.activity.editedBy", { name: who }) : tr(L, "console.contactDetail.activity.edited"), who: wid, siteId: sid });
  }
  // 링크로 들어옴: 이벤트는 link_id 와 click_id 만 들고 링크 값은 그때그때 읽는다
  const links = await linkActivities(ctx.workspace.id, ctx.workspace.slug, events.filter((e) => e.type === "contact.attributed" && e.aggregate_id === contactId), L);
  for (const l of links) act.push({ at: l.at, kind: "link", text: l.text, sub: l.sub, who: "contact", siteId: null, link: l });
  // 받은 발송(quiry 센드): 센드를 끈 뒤에도 기록은 그대로 보인다. 센드 마이그레이션 전이면 건너뛴다
  try {
    const sends = must(await db().from("send_recipients").select("sent_at,opened_at,clicked_at,bounced_at,sends(subject)").eq("workspace_id", ctx.workspace.id).eq("contact_id", contactId).eq("status", "sent").not("sent_at", "is", null).order("sent_at", { ascending: false }).limit(50)) as unknown as
      { sent_at: string; opened_at: string | null; clicked_at: string | null; bounced_at: string | null; sends: { subject: string } | { subject: string }[] | null }[];
    for (const r of sends) {
      const subject = (Array.isArray(r.sends) ? r.sends[0]?.subject : r.sends?.subject) ?? "";
      const state = r.bounced_at ? "bounced" : r.clicked_at ? "clicked" : r.opened_at ? "opened" : "sent";
      act.push({ at: r.sent_at, kind: "notice", text: tr(L, "send.activity.received"), sub: `${subject} · ${tr(L, `send.activity.${state}`)}`.trim(), who: "auto", siteId: null, svc: "send" });
    }
  } catch { /* 센드 테이블이 아직 없다 */ }
  for (const a of act) a.svc ??= SVC_OF[a.kind];
  act.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  const siteIds = (must(await db().from("contact_sites").select("widget_id").eq("workspace_id", ctx.workspace.id).eq("contact_id", contactId)) as { widget_id: string }[]).map((r) => r.widget_id);
  const firstConv = [...convs].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0];
  return {
    cards, activity: act,
    kpi: {
      total: convs.length, open: convs.filter((c) => c.status === "open").length, closed: convs.filter((c) => c.status === "closed").length,
      firstReplyMs: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null, replied: gaps.length,
      lastConv: cards.length ? [...cards].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] : null,
      notices: sent.length, lastNotice: sent.map((s) => s.at).sort().at(-1) ?? null,
    },
    sites: siteIds.map((id) => siteOf.get(id)).filter(Boolean) as SiteRef[],
    firstPage: pathOf(firstConv?.page_url ?? null, true),
    firstLink: links.filter((l) => l.first).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0] ?? null,
    firstSeen: (createdAt: string) => firstSeenOf(createdAt, convs),
  };
}

function pathOf(u: string | null, withHost = false) {
  if (!u) return null;
  try { const x = new URL(u); return (withHost ? x.host : "") + (x.pathname + x.search || "/"); } catch { return u; }
}

export function fmtDuration(ms: number, locale: Locale = "ko") {
  const m = Math.round(ms / 60000);
  if (m < 60) return tn(locale, "console.time.minutes", Math.max(1, m));
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return r ? tr(locale, "console.time.hoursMinutes", { hours: h, minutes: r }) : tn(locale, "console.time.hours", h);
  const d = Math.floor(h / 24), rh = h % 24;
  return rh ? tr(locale, "console.time.daysHours", { days: d, hours: rh }) : tn(locale, "console.time.days", d);
}

// 내 저장한 검색. 테이블이 아직 없는 환경(마이그레이션 전)에서는 null 을 돌려 화면이 기능을 숨긴다
export async function savedSearches(ctx: ConsoleCtx) {
  const r = await db().from("saved_searches").select("id,name,query").eq("workspace_id", ctx.workspace.id).eq("account_id", ctx.account.id)
    .order("created_at", { ascending: false }).limit(20);
  return r.error ? null : (r.data as { id: string; name: string; query: string }[]);
}

// 방금 가져온 고객 목록의 열: 지금 받는 광고 채널(없고 거부한 것이 있으면 optedOut)과 이용약관에 동의한 시각
export type ImportCell = { ad: ConsentChannel[]; optedOut: boolean; termsAt: string | null };
export async function importCells(wsId: string, contactIds: string[]): Promise<Map<string, ImportCell>> {
  const items = must(await db().from("consent_items").select("id,name,template_key").eq("workspace_id", wsId)) as { id: string; name: string; template_key: string | null }[];
  const rows = items.length ? await readIn<{ contact_id: string; item_id: string; status: string; event_id: number | null }>(contactIds,
    (p) => db().from("consents").select("contact_id,item_id,status,event_id").eq("workspace_id", wsId).in("contact_id", p), ["contact_id", "item_id"]) : [];
  const itemOf = new Map(items.map((i) => [i.id, i]));
  const terms = rows.filter((r) => r.status === "granted" && r.event_id && isTermsName(itemOf.get(r.item_id)?.name ?? ""));
  const events = await readIn<{ id: number; occurred_at: string }>(terms.map((r) => String(r.event_id)),
    (p) => db().from("consent_events").select("id,occurred_at").eq("workspace_id", wsId).in("id", p), ["id"]);
  const atOf = new Map(events.map((e) => [Number(e.id), e.occurred_at]));
  const out = new Map<string, ImportCell>(contactIds.map((id) => [id, { ad: [], optedOut: false, termsAt: null }]));
  for (const r of rows) {
    const c = out.get(r.contact_id)!, key = itemOf.get(r.item_id)?.template_key ?? "";
    const channel = key === "night_ad" ? undefined : CHANNEL_OF[key]; // 야간 광고는 채널을 받는다는 뜻이 아니다
    if (channel && r.status === "withdrawn") c.optedOut = true;
    else if (channel && !c.ad.includes(channel)) c.ad.push(channel);
  }
  for (const r of terms) out.get(r.contact_id)!.termsAt = atOf.get(Number(r.event_id)) ?? null;
  for (const c of out.values()) c.ad.sort(); // mail, sms 순
  return out;
}

// 동의 필터의 선택지: 항목(이름, 채널)과 항목마다 배포한 버전 이름. 항목 옆 건수는 contactsPage 의 consentGranted
// ponytail: 항목 수만큼 문구를 한 번에 읽는다. 항목은 많아야 수십 개
export async function consentFilterOptions(ctx: ConsoleCtx) {
  const wsId = ctx.workspace.id;
  const [items, texts] = await Promise.all([
    must(await db().from("consent_items").select("id,name,template_key,widget_id").eq("workspace_id", wsId).order("created_at", { ascending: true }).order("id")) as { id: string; name: string; template_key: string | null; widget_id: string }[],
    must(await db().from("consent_texts").select("item_id,version").eq("workspace_id", wsId).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false })) as { item_id: string; version: string }[],
  ]);
  const siteName = new Map((await termSites(wsId)).map((s) => [s.id, s.name]));
  return items.map((i) => ({ ...i, site: siteName.get(i.widget_id) ?? "", channel: i.template_key ? CHANNEL_OF[i.template_key] ?? null : null, versions: texts.filter((x) => x.item_id === i.id).map((x) => x.version) }));
}
