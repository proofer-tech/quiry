import "server-only";
import { db, must } from "./db";
import { contactsIndex, sitesOf, type ContactQuery, type ContactRow } from "./crm-data";
import { listFieldDefs } from "./contact-tags";
import type { ConsoleCtx } from "./console-auth";

// 센드 받는 사람 고르기의 조건, 표, 조건 추가 팝오버 데이터.
// 조건 규칙과 조회는 고객 목록(contactsIndex)을 그대로 쓴다: 항목 안에서는 하나라도, 항목끼리는 모두 맞아야 고른다. 연락처 항목만 고른 값이 모두 있어야 한다.

export type AudCond = { site?: string[]; tag?: string[]; contact?: string[]; mail?: string[]; seen?: string; src?: string[]; field?: Record<string, string> };
const UUID = /^[0-9a-f-]{36}$/i;
const SEEN = ["today", "7d", "30d"];
const BIG = { limit: Number.MAX_SAFE_INTEGER, contacts: 20000 };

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
export const cleanIds = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 5000);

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
  status: "ok" | "out" | "add" | "cond" | "off" | "bounced" | "noemail"; // 받음, 직접 뺌, 직접 더함, 조건 밖, 수신 거부, 반송, 이메일 없음
  on: boolean; blocked: boolean;
};
export type PickSum = { cond: number; noEmail: number; off: number; bounced: number; out: number; add: number; total: number };
export type PickPage = { rows: PickRow[]; page: number; pages: number; shown: number; counts: { all: number; in: number; out: number }; sum: PickSum };
export const PICK_PER = 10;

const DAY = 86_400_000;
export async function pickPage(ctx: ConsoleCtx, a: { cond: AudCond; out: string[]; add: string[] }, v: { view: "all" | "in" | "out"; q: string; page: number }): Promise<PickPage> {
  const idx = await contactsIndex(ctx, condQuery(a.cond), BIG);
  const mail = idx.mailState;
  const inRows = idx.rows.filter((r) => !r.locked);
  const inSet = new Set(inRows.map((r) => r.id)), outS = new Set(a.out), addS = new Set(a.add);
  const needU = !!v.q.trim() || a.add.some((id) => !inSet.has(id));
  const uni = needU ? (await contactsIndex(ctx, {}, BIG)).rows.filter((r) => !r.locked) : [];
  const byId = new Map<string, ContactRow>([...uni, ...inRows].map((r) => [r.id, r]));
  const blocked = (r: ContactRow) => stateOf(r, mail) !== "ok";
  const gets = (r: ContactRow) => !blocked(r) && ((inSet.has(r.id) && !outS.has(r.id)) || addS.has(r.id));
  const status = (r: ContactRow): PickRow["status"] => {
    const s = stateOf(r, mail);
    if (s !== "ok") return s;
    if (addS.has(r.id)) return "add";
    if (inSet.has(r.id) && outS.has(r.id)) return "out";
    return inSet.has(r.id) ? "ok" : "cond";
  };
  const base = [...inRows, ...a.add.filter((id) => !inSet.has(id)).map((id) => byId.get(id)).filter((r): r is ContactRow => !!r)];
  const q = v.q.trim().toLowerCase();
  const found = q ? uni.filter((r) => `${r.label} ${r.identities.map((i) => `${i.value} ${i.display}`).join(" ")}`.toLowerCase().includes(q)) : base;
  const on = base.filter(gets).length;
  const list = found.filter((r) => (v.view === "in" ? gets(r) : v.view === "out" ? !gets(r) : true));
  const pages = Math.max(1, Math.ceil(list.length / PICK_PER)), page = Math.min(Math.max(0, v.page), pages - 1);
  const rows = list.slice(page * PICK_PER, page * PICK_PER + PICK_PER).map((r): PickRow => ({
    id: r.id, name: r.label, email: r.identities.find((i) => i.kind === "email")?.display ?? "", tags: r.tags.map((x) => x.name),
    seenDays: r.last_seen_at ? Math.max(0, Math.floor((Date.now() - Date.parse(r.last_seen_at)) / DAY)) : null, status: status(r), on: gets(r), blocked: blocked(r),
  }));
  const st = inRows.map((r) => stateOf(r, mail));
  const sum: PickSum = {
    cond: inRows.length, noEmail: st.filter((s) => s === "noemail").length, off: st.filter((s) => s === "off").length, bounced: st.filter((s) => s === "bounced").length,
    out: inRows.filter((r) => !blocked(r) && outS.has(r.id)).length, add: base.filter((r) => !inSet.has(r.id) && addS.has(r.id) && !blocked(r)).length, total: on,
  };
  return { rows, page, pages, shown: list.length, counts: { all: base.length, in: on, out: base.length - on }, sum };
}

// 최종 고객 id: (조건 - 직접 뺌) + 직접 더함
export async function finalIds(ctx: ConsoleCtx, a: { cond: AudCond; out: string[]; add: string[] }): Promise<{ ids: string[]; matched: number }> {
  const inIds = await condIds(ctx, a.cond);
  const outS = new Set(a.out);
  return { ids: [...new Set([...inIds.filter((id) => !outS.has(id)), ...a.add])], matched: inIds.length };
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
    const rows = must(await db().from("contact_field_values").select("field_id,value").eq("workspace_id", ctx.workspace.id).in("field_id", selects.map((d) => d.id)).limit(50000)) as { field_id: string; value: string }[];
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
