import "server-only";
import { db, must, readAll } from "./db";
import { contactsIndex, sitesOf, type ContactQuery, type ContactRow } from "./crm-data";
import { listFieldDefs } from "./lead";
import type { ConsoleCtx } from "./console-auth";

// 센드 받는 사람 고르기의 조건, 표, 조건 추가 팝오버 데이터.
// 조건 규칙과 조회는 고객 목록(contactsIndex)을 그대로 쓴다: 항목 안에서는 하나라도, 항목끼리는 모두 맞아야 고른다. 연락처 항목만 고른 값이 모두 있어야 한다.

export type AudCond = { site?: string[]; tag?: string[]; contact?: string[]; mail?: string[]; seen?: string; src?: string[]; field?: Record<string, string> };
const UUID = /^[0-9a-f-]{36}$/i;
const SEEN = ["today", "7d", "30d"];
const BIG = { limit: Number.MAX_SAFE_INTEGER };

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
const stateOf = (r: ContactRow, mail: Map<string, "on" | "off" | "bounced">): PickState =>
  !r.identities.some((i) => i.kind === "email") ? "noemail" : mail.get(r.id) === "off" ? "off" : mail.get(r.id) === "bounced" ? "bounced" : "ok";

// 조건에 맞는 고객 id(잠긴 고객은 뺀다)
export async function condIds(ctx: ConsoleCtx, cond: AudCond): Promise<string[]> {
  const { rows } = await contactsIndex(ctx, condQuery(cond), BIG);
  return rows.filter((r) => !r.locked).map((r) => r.id);
}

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
async function scope(ctx: ConsoleCtx, a: PickArg, v: PickView) {
  const idx = await contactsIndex(ctx, condQuery(a.cond), BIG);
  const mail = idx.mailState;
  const inRows = idx.rows.filter((r) => !r.locked);
  const inSet = new Set(inRows.map((r) => r.id)), pickS = new Set(a.pick);
  const needU = !!v.q.trim() || a.pick.some((id) => !inSet.has(id));
  const uni = needU ? (await contactsIndex(ctx, {}, BIG)).rows.filter((r) => !r.locked) : [];
  const byId = new Map<string, ContactRow>([...uni, ...inRows].map((r) => [r.id, r]));
  const blocked = (r: ContactRow) => stateOf(r, mail) !== "ok";
  const gets = (r: ContactRow) => !blocked(r) && pickS.has(r.id);
  // 조건 밖에서 체크했던 사람도 합계에는 들고, 받는 사람 탭에서는 보인다
  const base = [...inRows, ...a.pick.filter((id) => !inSet.has(id)).map((id) => byId.get(id)).filter((r): r is ContactRow => !!r)];
  const q = v.q.trim().toLowerCase();
  const found = q ? uni.filter((r) => `${r.label} ${r.identities.map((i) => `${i.value} ${i.display}`).join(" ")}`.toLowerCase().includes(q)) : base;
  const list = found.filter((r) => (v.view === "in" ? gets(r) : v.view === "out" ? !gets(r) : true));
  return { mail, inRows, base, list, blocked, gets };
}

// 필터(조건, 탭, 검색어)에 든 받을 수 있는 사람 id 전부. 머리 체크박스가 쪽과 무관하게 쓴다
export async function pickAllIds(ctx: ConsoleCtx, a: PickArg, v: PickView): Promise<string[]> {
  const s = await scope(ctx, a, v);
  return s.list.filter((r) => !s.blocked(r)).map((r) => r.id);
}

const DAY = 86_400_000;
export async function pickPage(ctx: ConsoleCtx, a: PickArg, v: PickView & { page: number }): Promise<PickPage> {
  const { mail, inRows, base, list, blocked, gets } = await scope(ctx, a, v);
  const on = base.filter(gets).length;
  const pages = Math.max(1, Math.ceil(list.length / PICK_PER)), page = Math.min(Math.max(0, v.page), pages - 1);
  const status = (r: ContactRow): PickRow["status"] => { const s = stateOf(r, mail); return s !== "ok" ? s : gets(r) ? "ok" : "out"; };
  const rows = list.slice(page * PICK_PER, page * PICK_PER + PICK_PER).map((r): PickRow => ({
    id: r.id, name: r.label, email: r.identities.find((i) => i.kind === "email")?.display ?? "", tags: r.tags.map((x) => x.name),
    seenDays: r.last_seen_at ? Math.max(0, Math.floor((Date.now() - Date.parse(r.last_seen_at)) / DAY)) : null, status: status(r), on: gets(r), blocked: blocked(r),
  }));
  const pickable = list.filter((r) => !blocked(r));
  return { rows, page, pages, shown: list.length, pickable: pickable.length, picked: pickable.filter(gets).length, counts: { all: base.length, in: on, out: base.length - on }, sum: { cond: inRows.length, total: on } };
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
const within = (iso: string | null, days: number) => !!iso && Date.now() - Date.parse(iso) < days * DAY;
export async function condOptions(ctx: ConsoleCtx, draft: AudCond): Promise<CondOptions> {
  const idx = await contactsIndex(ctx, condQuery(draft), BIG);
  const [sites, defs] = await Promise.all([sitesOf(ctx), listFieldDefs(ctx.workspace.id)]);
  const mail = idx.mailState;
  const selects = defs.filter((d) => d.kind === "select" && d.options?.length);
  const counts = new Map<string, number>();
  if (selects.length) {
    const rows = await readAll<{ field_id: string; value: string }>(() => db().from("contact_field_values").select("field_id,value").eq("workspace_id", ctx.workspace.id).in("field_id", selects.map((d) => d.id)), ["contact_id", "field_id"]);
    for (const r of rows) counts.set(`${r.field_id}\n${r.value}`, (counts.get(`${r.field_id}\n${r.value}`) ?? 0) + 1);
  }
  return {
    matched: idx.matched,
    groups: {
      site: sites.map((s) => ({ v: s.id, label: s.name, n: idx.facet("sites", (r) => r.sites.includes(s.id)) })),
      tag: idx.tagList.map((x) => ({ v: x.id, label: x.name, n: idx.facet("tags", (r) => r.tags.some((y) => y.id === x.id)) })),
      contact: [
        { v: "email", n: idx.facet("contact", (r) => r.identities.some((i) => i.kind === "email")) },
        { v: "phone", n: idx.facet("contact", (r) => r.identities.some((i) => i.kind !== "email")) },
      ],
      mail: (["on", "off", "bounced"] as const).map((k) => ({ v: k, n: idx.facet("sendMail", (r) => (mail.get(r.id) ?? "on") === k) })),
      seen: [["today", 1], ["7d", 7], ["30d", 30]].map(([k, d]) => ({ v: k as string, n: idx.facet("seen", (r) => within(r.last_seen_at, d as number)) })),
      src: (["widget", "channeltalk", "import"] as const).map((k) => ({ v: k, n: idx.facet("src", (r) => (r.source === "channeltalk" || r.source === "import" ? r.source : "widget") === k) })),
      field: selects.flatMap((d) => (d.options ?? []).map((o) => ({ v: `${d.id}=${o}`, label: `${d.name}: ${o}`, n: counts.get(`${d.id}\n${o}`) ?? 0 }))),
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
