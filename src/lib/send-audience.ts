import "server-only";
import { db, must, readIn, rpc } from "./db";
import { contactsPage, pageParams, sitesOf, type ContactQuery } from "./crm-data";
import { labelOf, type Identity } from "./console-data";
import { displayIdentity } from "./identity";
import { listTags } from "./lead";
import type { ConsoleCtx } from "./console-auth";

// 센드 받는 사람 고르기의 조건, 표, 조건 추가 팝오버 데이터.
// 조건 규칙은 고객 목록의 DB 함수(contacts_page)를 그대로 쓴다: 항목 안에서는 하나라도, 항목끼리는 모두 맞아야 고른다. 연락처 항목만 고른 값이 모두 있어야 한다.

export type AudCond = { site?: string[]; tag?: string[]; contact?: string[]; mail?: string[]; seen?: string; src?: string[]; field?: Record<string, string> };
const UUID = /^[0-9a-f-]{36}$/i;
const SEEN = ["today", "7d", "30d"];

export function cleanCond(c: unknown): AudCond {
  const o = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
  const list = (v: unknown, ok: (x: string) => boolean) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && ok(x)).slice(0, 50);
  const out: AudCond = {};
  const site = list(o.site, (x) => UUID.test(x)), tag = list(o.tag, (x) => UUID.test(x));
  const contact = list(o.contact, (x) => x === "email" || x === "phone"), mail = list(o.mail, (x) => x === "on" || x === "off" || x === "bounced");
  const src = list(o.src, (x) => x === "widget" || x === "channeltalk" || x === "import");
  if (site.length) out.site = site;
  if (tag.length) out.tag = tag;
  if (contact.length) out.contact = contact;
  if (mail.length) out.mail = mail;
  if (src.length) out.src = src;
  if (typeof o.seen === "string" && SEEN.includes(o.seen)) out.seen = o.seen;
  if (o.field && typeof o.field === "object") {
    const f = Object.entries(o.field as Record<string, unknown>).filter(([k, v]) => UUID.test(k) && typeof v === "string" && v).slice(0, 20);
    if (f.length) out.field = Object.fromEntries(f.map(([k, v]) => [k, (v as string).slice(0, 100)]));
  }
  return out;
}
export const condQuery = (c: AudCond): ContactQuery => ({ sites: c.site, tags: c.tag, contact: c.contact, sendMail: c.mail, seen: c.seen, src: c.src, fields: c.field });
export const cleanIds = (v: unknown, max = 5000): string[] => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, max);
export const PICK_MAX = 20000;

// 모든 고객을 볼 수 있는 ctx. 예약 발송과 MCP 처럼 화면 없이 받는 사람을 확정할 때 쓴다
export async function systemCtx(wsId: string): Promise<ConsoleCtx> {
  const w = must(await db().from("workspaces").select("id,slug,name,theme,settings,owner_account_id,deleted_at,locked_at").eq("id", wsId).single()) as ConsoleCtx["workspace"];
  const a = w.owner_account_id ? must(await db().from("accounts").select("id,email,name,avatar_url,avatar_animal,avatar_color,locale").eq("id", w.owner_account_id).maybeSingle()) as ConsoleCtx["account"] | null : null;
  const account = a ?? { id: "00000000-0000-0000-0000-000000000000", email: "", name: null, avatar_url: null, avatar_animal: null, avatar_color: null, locale: "ko" };
  return { account, locale: "ko", workspace: w, permissions: new Set<string>(), isOwner: true, can: () => true };
}

export type PickState = "ok" | "off" | "bounced" | "noemail";

// 조건, 표, 전체 고르기는 DB 함수(send_pick)가 한다. 결과는 json 한 값이라 1000줄 상한에 걸리지 않는다
const sendPick = async <T,>(ctx: ConsoleCtx, cond: AudCond, a: Record<string, unknown>) =>
  rpc<T>("send_pick", { p_ws: ctx.workspace.id, p: await pageParams(ctx, condQuery(cond)), a });

// 조건에 맞는 고객 id(잠긴 고객은 뺀다)
export const condIds = (ctx: ConsoleCtx, cond: AudCond) => sendPick<string[]>(ctx, cond, { mode: "cond" });

export type PickRow = {
  id: string; name: string; email: string; tags: string[]; seenDays: number | null;
  status: "ok" | "out" | "off" | "bounced" | "noemail"; // 받음(체크함), 체크 안 함, 수신 거부, 반송, 이메일 없음
  on: boolean; blocked: boolean;
};
export type PickSum = { cond: number; total: number };
export type PickPage = { rows: PickRow[]; page: number; pages: number; shown: number; pickable: number; picked: number; counts: { all: number; in: number; out: number }; sum: PickSum };
export const PICK_PER = 10;
export type PickArg = { cond: AudCond; pick: string[] };
type PickView = { view: "all" | "in" | "out"; q: string };

// 받는 사람은 체크한 사람(pick)뿐이다. 조건은 표에 보일 후보를 좁힐 뿐이고 체크 상태를 바꾸지 않는다.
// 조건 밖에서 체크했던 사람도 합계에는 들고, 받는 사람 탭에서는 보인다. 검색은 조건과 무관하게 전체 고객에서 찾는다
async function scoped<T>(ctx: ConsoleCtx, a: PickArg, v: PickView, extra: Record<string, unknown>) {
  return sendPick<T>(ctx, a.cond, { ...extra, pick: a.pick, view: v.view, q: v.q.trim().toLowerCase(), all: Object.keys(a.cond).length ? await pageParams(ctx, {}) : null });
}

// 필터(조건, 탭, 검색어)에 든 받을 수 있는 사람 id 전부. 머리 체크박스가 쪽과 무관하게 쓴다
export const pickAllIds = (ctx: ConsoleCtx, a: PickArg, v: PickView) => scoped<string[]>(ctx, a, v, { mode: "ids" });

const DAY = 86_400_000;
export async function pickPage(ctx: ConsoleCtx, a: PickArg, v: PickView & { page: number }): Promise<PickPage> {
  const res = await scoped<{ shown: number; pickable: number; picked: number; pages: number; page: number; cond: number; all: number; on: number; rows: { id: string; state: PickState; on: boolean }[] }>(ctx, a, v, { mode: "page", page: v.page, per: PICK_PER });
  const ws = ctx.workspace.id, ids = res.rows.map((r) => r.id), pii = ctx.can("contact.pii.read");
  const [contacts, idents, links, tagList] = await Promise.all([
    readIn<{ id: string; name: string | null; last_seen_at: string | null }>(ids, (p) => db().from("contacts").select("id,name,last_seen_at").eq("workspace_id", ws).in("id", p), ["id"]),
    readIn<{ contact_id: string; kind: string; value: string; verified_at: string | null }>(ids, (p) => db().from("contact_identities").select("contact_id,kind,value,verified_at").eq("workspace_id", ws).in("contact_id", p), ["id"]),
    readIn<{ contact_id: string; tag_id: string }>(ids, (p) => db().from("contact_tag_links").select("contact_id,tag_id").eq("workspace_id", ws).in("contact_id", p), ["contact_id", "tag_id"]),
    listTags(ws),
  ]);
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const tagName = new Map(tagList.map((t) => [t.id, t.name]));
  const rows = res.rows.flatMap((r): PickRow[] => {
    const c = byId.get(r.id);
    if (!c) return []; // 두 조회 사이에 지워진 고객
    const mine: Identity[] = idents.filter((i) => i.contact_id === r.id).map((i) => ({ kind: i.kind, value: pii ? i.value : "", verified_at: i.verified_at, display: displayIdentity(i.kind, i.value, pii) }));
    return [{
      id: r.id, name: labelOf(c.name, mine, ctx.locale), email: mine.find((i) => i.kind === "email")?.display ?? "",
      tags: links.filter((l) => l.contact_id === r.id).flatMap((l) => tagName.get(l.tag_id) ?? []).sort((x, y) => x.localeCompare(y, "ko")),
      seenDays: c.last_seen_at ? Math.max(0, Math.floor((Date.now() - Date.parse(c.last_seen_at)) / DAY)) : null,
      status: r.state !== "ok" ? r.state : r.on ? "ok" : "out", on: r.on, blocked: r.state !== "ok",
    }];
  });
  return { rows, page: res.page, pages: res.pages, shown: res.shown, pickable: res.pickable, picked: res.picked, counts: { all: res.all, in: res.on, out: res.all - res.on }, sum: { cond: res.cond, total: res.on } };
}

// 최종 고객 id. pick 이 있으면 체크한 사람만이고, 없으면 옛 형식이다: (조건 - 직접 뺌) + 직접 더함
export async function finalIds(ctx: ConsoleCtx, a: { cond: AudCond; pick?: string[]; out?: string[]; add?: string[] }): Promise<{ ids: string[]; matched: number }> {
  if (a.pick) return { ids: a.pick, matched: a.pick.length };
  const inIds = await condIds(ctx, a.cond);
  const outS = new Set(a.out ?? []);
  return { ids: [...new Set([...inIds.filter((id) => !outS.has(id)), ...(a.add ?? [])])], matched: inIds.length };
}

// ---- 조건 추가 팝오버: 항목별 값과 값마다 사람 수 ----
export type CondItem = { v: string; label?: string; n: number };
export type CondOptions = { matched: number; groups: Record<"site" | "tag" | "contact" | "mail" | "seen" | "src" | "field", CondItem[]> };
export async function condOptions(ctx: ConsoleCtx, draft: AudCond): Promise<CondOptions> {
  // 고객 행은 읽지 않고(limit 0) 건수만 받는다
  const [res, sites] = await Promise.all([contactsPage(ctx, condQuery(draft), { limit: 0 }), sitesOf(ctx)]);
  const f = res.facets;
  const selects = res.fieldDefs.filter((d) => d.kind === "select" && d.options?.length);
  const counts = selects.length ? await rpc<Record<string, number>>("send_field_counts", { p_ws: ctx.workspace.id, p_fields: selects.map((d) => d.id) }) : {};
  return {
    matched: res.matched,
    groups: {
      site: sites.map((s) => ({ v: s.id, label: s.name, n: f.sites[s.id] ?? 0 })),
      tag: res.tagList.map((x) => ({ v: x.id, label: x.name, n: f.tags[x.id] ?? 0 })),
      contact: (["email", "phone"] as const).map((k) => ({ v: k, n: f.contact[k] ?? 0 })),
      mail: (["on", "off", "bounced"] as const).map((k) => ({ v: k, n: f.sendMail[k] ?? 0 })),
      seen: SEEN.map((k) => ({ v: k, n: f.seen[k] ?? 0 })),
      src: (["widget", "channeltalk", "import"] as const).map((k) => ({ v: k, n: f.src[k] ?? 0 })),
      field: selects.flatMap((d) => (d.options ?? []).map((o) => ({ v: `${d.id}=${o}`, label: `${d.name}: ${o}`, n: counts[`${d.id}\n${o}`] ?? 0 }))),
    },
  };
}

// ---- 동의로 걸러내기(D12, D13) ----
// 광고(ad)는 마케팅 동의(marketing_email)가 있어야 하고, 야간(21시~8시, 한국 시각)이면 야간 동의(night_ad)도 있어야 한다. 메일의 야간 동의는 법정 요건이 아니라 서비스 정책이다.
// 일반(general)은 메일에 동의 요청이 보일 때만 개인정보 동의(privacy)가 없는 사람을 뺀다. 보이지 않으면 아무도 빼지 않는다.
// 사이트 기준은 보내는 사람의 사이트(sends.widget_id)다. consents 가 없는 환경(묶음 4 이관 전)에서는 send_pref(contacts.send_mail_off_at)를 읽는다: 끈 사람은 마케팅과 개인정보 동의가 없는 것으로 보고, 야간 동의는 기록이 없어 없는 것으로 본다.
export type ConsentExcluded = { marketing: number; night: number; consent: number };
export type ConsentGranted = { marketing: Set<string>; night: Set<string>; privacy: Set<string> };
export const isNight = (at: Date) => { const h = (at.getUTCHours() + 9) % 24; return h >= 21 || h < 8; };

// 동의 집합이 이미 정해진 뒤의 계산. 광고에서 마케팅이 먼저, 그다음 야간이다(한 사람은 한 이유로만 센다).
export function applyConsent(ids: string[], g: ConsentGranted, o: { purpose: "general" | "ad"; night: boolean; consentShown: boolean }): { ids: string[]; excluded: ConsentExcluded } {
  const excluded: ConsentExcluded = { marketing: 0, night: 0, consent: 0 };
  const keep = ids.filter((id) => {
    if (o.purpose === "ad") {
      if (!g.marketing.has(id)) { excluded.marketing++; return false; }
      if (o.night && !g.night.has(id)) { excluded.night++; return false; }
      return true;
    }
    if (o.consentShown && !g.privacy.has(id)) { excluded.consent++; return false; }
    return true;
  });
  return { ids: keep, excluded };
}

const KEYS = ["privacy", "marketing_email", "night_ad"] as const;
const part = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));
// ponytail: 고객 200명씩 조회. 수만 명이면 서버 쪽 집계 함수로 옮긴다
export async function consentFilter(wsId: string, ids: string[], o: { purpose: "general" | "ad"; at: Date; consentShown?: boolean; siteId?: string | null }): Promise<{ ids: string[]; excluded: ConsentExcluded; via: "consents" | "send_pref" }> {
  const opt = { purpose: o.purpose, night: isNight(o.at), consentShown: !!o.consentShown };
  // 동의 항목은 사이트마다 따로라 보내는 사람의 사이트 항목으로만 거른다. 사이트를 못 정하면 항목이 없어 아무도 동의한 것으로 치지 않는다
  let iq = db().from("consent_items").select("id,template_key").eq("workspace_id", wsId).in("template_key", [...KEYS]);
  iq = o.siteId ? iq.eq("widget_id", o.siteId) : iq.is("widget_id", null);
  const items = await iq;
  const g: ConsentGranted = { marketing: new Set(), night: new Set(), privacy: new Set() };
  if (items.error) {
    // consents 테이블이 아직 없다(42P01, PostgREST PGRST205). 다른 오류는 그대로 올린다
    if (items.error.code !== "42P01" && items.error.code !== "PGRST205") throw new Error(items.error.message);
    for (const p of part(ids, 200)) {
      const rows = must(await db().from("contacts").select("id,send_mail_off_at").eq("workspace_id", wsId).in("id", p)) as { id: string; send_mail_off_at: string | null }[];
      for (const r of rows) if (!r.send_mail_off_at) { g.marketing.add(r.id); g.privacy.add(r.id); }
    }
    return { ...applyConsent(ids, g, opt), via: "send_pref" };
  }
  const slot: Record<string, Set<string>> = {};
  for (const it of items.data as { id: string; template_key: string }[]) slot[it.id] = it.template_key === "privacy" ? g.privacy : it.template_key === "night_ad" ? g.night : g.marketing;
  const itemIds = Object.keys(slot);
  if (itemIds.length) for (const p of part(ids, 200)) {
    const rows = must(await db().from("consents").select("contact_id,item_id").eq("workspace_id", wsId).eq("status", "granted").in("item_id", itemIds).in("contact_id", p)) as { contact_id: string; item_id: string }[];
    for (const r of rows) slot[r.item_id]?.add(r.contact_id);
  }
  return { ...applyConsent(ids, g, opt), via: "consents" };
}
