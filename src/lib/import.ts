import "server-only";
import { db, must, rpc } from "./db";
import { t, type Locale } from "./i18n";
import { normEmail, normPhone } from "./identity";
import { IMPORT_LIMITS, type Stibee, isParseError, parseCsv, parseLocalTime, readImport, readSendMail, toCsv, colLabel, type ImportKind, type ParsedFile, type ParsedRow, type TableKind } from "./import-csv";
import { maxLen, QUESTION_COLS, type QuestionRow } from "./form-submit";
import { versionName } from "./term-version";
import { fieldValuesOf, listFieldDefs, listTags, tagsOf, type FieldDef } from "./lead";

// 데이터 가져오기 서버 쪽. 미리보기와 반영은 같은 계획(plan)을 쓴다: 파일 전체를 한 번에 읽고 기존 고객 색인과 맞춰 작업(ops)을 만들면,
// 미리보기는 그 수를 보여 주고 반영은 같은 작업을 조각으로 나눠 cmd_import_chunk 에 넘긴다(한 트랜잭션 단위).
// 계획은 저장소(attachments 버킷 <ws>/imports/<토큰>.json)에 둔다. 요청 한 번에 끝나지 않는 큰 파일을 조각으로 이어 받기 위해서다.
// 반영이 끝나거나 취소하면 지우고, 끝내지 않은 것은 파기 크론이 하루 뒤 지운다(privacy.ts runPurge).

export const IMPORT_PERM: Record<ImportKind, string> = { contacts: "contact.edit", conversations: "workspace.settings", form_responses: "form.manage" };
export const IMPORT_UNDO_MS = 24 * 3600_000;
const LEN = { name: 100, memo: 4000, external_id: 200, body: 8000 };
const CHUNK = { contacts: 200, messages: 1000, responses: 500 };

type Idents = { emails: string[]; phones: string[] };
// tags: 태그 이름, fields: { 필드 id 또는 'n:<새 필드 이름>': 값 }, sites: 사이트 id(cmd_import_chunk 가 읽는다. 20261206040000)
// consents: 과거 동의 이관. cmd_import_chunk 가 import_apply_extras 로 cmd_consent(source=import) 에 넘긴다(20261216020000)
export type ConsentOp = { item_id: string; kind: "granted" | "withdrawn"; at: string; text_id: string | null; meta?: { path: string; evidence: string } };
// mail_off: 발송 메일 안 받음으로 넣는다. at 은 '메일 끈 시각'(없으면 null: cmd_import_chunk 가 반영 시각을 쓴다). 이미 끈 고객은 DB 가 그대로 둔다(20261223070000)
export type MailOff = { at: string | null };
type Extras = { tags?: string[]; fields?: Record<string, string>; sites?: string[]; consents?: ConsentOp[]; mail_off?: MailOff };
type Full = Required<Omit<Extras, "mail_off">> & Pick<Extras, "mail_off">;
export type Op =
  | ({ t: "c_new"; ref: string; name: string | null; memo: string | null; external_id: string | null } & Idents & Extras)
  | ({ t: "c_upd"; id: string; name?: string; memo?: string; external_id?: string } & Idents & Extras)
  | { t: "resp"; contact: string | null; answers: Record<string, string | string[]>; submitted_at: string }
  | { t: "conv"; contact: string; status: "open" | "closed"; msgs: { s: "contact" | "operator"; k: "message" | "note"; a: string | null; b: string; at: string }[] };
export type Skip = { row: number; reason: string; cells: string[] };
export type FirstConv = { conv: string; name: string; status: string; msgs: { who: string; at: string; body: string }[] };
// 고객 파일 미리보기: 열마다 들어가는 곳(to), 새로 만들 태그 수, 맞는 필드가 없는 열, 사이트를 못 찾은 줄
export type ContactColTo = "name" | "email" | "phone" | "external_id" | "memo" | "site" | "tags" | "send_mail" | "send_mail_off_at" | "consent_item" | "consent_status" | "consent_at" | "consent_version" | "field" | "new_field" | "memo_append" | "skip";
export type ContactPreview = { stibee?: { mail: "on" | "off" | null; ask: boolean; consent: number; no_date: number; blocked: "site" | "item" | null; ad: string[] }; cols: { header: string; to: ContactColTo; field?: string }[]; consents?: number; mail_off?: number; new_tags: number; new_tag_names: string[]; unmatched_cols: string[]; site_missing: { row: number; value: string }[]; site_missing_total: number; site: string | null };
export type ExtraChoice = "field" | "memo" | "skip";
export type PlanOpts = { mail?: "on" | "off" | null; site?: string | null; extra?: Record<string, ExtraChoice>; extraDefault?: ExtraChoice }; // site: 파일 전체 사이트 id, extra: 맞는 필드가 없는 열 이름 -> 처리(기본 건너뛰기)
export type Summary = { contact?: ContactPreview; first?: FirstConv; locked_conversations?: number; kind: ImportKind; rows: number; new: number; updated: number; skipped: number; locked: number; conversations: number; messages: number; contacts_created: number; responses?: number; form_cols?: { mapped: string[]; unmapped: string[]; time: boolean }; first_resp?: { at: string; name: string | null; answers: { label: string; value: string }[] } };
export type Plan = { v: 1; kind: ImportKind; form_id?: string; file_name: string; header: string[]; skips: Skip[]; chunks: Op[][]; summary: Summary };
export type PlanFail = { error: "empty" | "missingColumn" | "tooManyRows" | "tooLarge"; message: string };

// ---- 고객 색인 ----
type Rec = { id: string; name: string | null; memo: string | null; external_id: string | null; email: Set<string>; phone: Set<string>; op?: Extract<Op, { t: "c_new" }>; upd?: Extract<Op, { t: "c_upd" }> };
class Index {
  by = new Map<string, Rec>();
  recs = new Map<string, Rec>();
  add(r: Rec) {
    this.recs.set(r.id, r);
    for (const e of r.email) this.by.set(`e:${e}`, r);
    for (const p of r.phone) this.by.set(`p:${p}`, r);
    if (r.external_id) this.by.set(`x:${r.external_id}`, r);
  }
  find(i: { emails: string[]; phones: string[]; ext: string | null }): Rec | null {
    for (const e of i.emails) { const r = this.by.get(`e:${e}`); if (r) return r; }
    for (const p of i.phones) { const r = this.by.get(`p:${p}`); if (r) return r; }
    return i.ext ? this.by.get(`x:${i.ext}`) ?? null : null;
  }
}
const batches = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function loadIndex(ws: string, keys: { emails: string[]; phones: string[]; ext: string[] }): Promise<Index> {
  const ids = new Set<string>();
  for (const [kind, vals] of [["email", keys.emails], ["phone", keys.phones]] as const) {
    for (const b of batches([...new Set(vals)], 150)) {
      const r = must(await db().from("contact_identities").select("contact_id").eq("workspace_id", ws).eq("kind", kind).in("value", b)) as { contact_id: string }[];
      r.forEach((x) => ids.add(x.contact_id));
    }
  }
  for (const b of batches([...new Set(keys.ext)], 150)) {
    const r = must(await db().from("contacts").select("id").eq("workspace_id", ws).is("merged_into", null).in("external_id", b)) as { id: string }[];
    r.forEach((x) => ids.add(x.id));
  }
  const idx = new Index();
  for (const b of batches([...ids], 150)) {
    const cs = must(await db().from("contacts").select("id,name,memo,external_id").eq("workspace_id", ws).is("merged_into", null).in("id", b)) as Omit<Rec, "email" | "phone">[];
    const is = must(await db().from("contact_identities").select("contact_id,kind,value").in("contact_id", cs.map((c) => c.id))) as { contact_id: string; kind: string; value: string }[];
    for (const c of cs) {
      const mine = is.filter((x) => x.contact_id === c.id);
      idx.add({ ...c, email: new Set(mine.filter((x) => x.kind === "email").map((x) => x.value)), phone: new Set(mine.filter((x) => x.kind === "phone").map((x) => x.value)) });
    }
  }
  return idx;
}

// ---- 줄 검사 ----
const words = (s: string) => s.split(/\s+/).filter(Boolean);
type Who = { emails: string[]; phones: string[]; ext: string | null };
type Bad = { bad: string };
const isBad = (x: unknown): x is Bad => !!x && typeof x === "object" && "bad" in x;

function whoOf(v: Record<string, string>, L: Locale): Who | Bad {
  const emails: string[] = [], phones: string[] = [];
  for (const w of words(v.email ?? "")) { const e = normEmail(w); if (!e) return { bad: t(L, "import.skip.emailFormat", { value: w }) }; emails.push(e); }
  // 한국 번호(+82)는 국번을 뺀 자리가 8자리 이상이어야 한다(010-123-45 같은 짧은 번호를 거른다)
  for (const w of words(v.phone ?? "")) { const p = normPhone(w); if (!p || (p.startsWith("+82") && p.length < 11)) return { bad: t(L, "import.skip.phoneFormat", { value: w }) }; phones.push(p); }
  const ext = (v.external_id ?? "").trim() || null;
  if (ext && ext.length > LEN.external_id) return { bad: t(L, "import.skip.tooLong", { field: colLabel("contacts", "external_id", L) }) };
  return { emails: [...new Set(emails)], phones: [...new Set(phones)], ext };
}
const hasWho = (w: Who) => !!(w.emails.length || w.phones.length || w.ext);

// 새 고객 작업을 만들고 색인에 가상 고객으로 올린다(같은 파일의 뒤 줄이 같은 고객이면 이 작업에 합친다)
let refSeq = 0;
function createContact(idx: Index, w: Who, name: string | null, memo: string | null): Rec {
  const ref = `n${++refSeq}`;
  const op: Extract<Op, { t: "c_new" }> = { t: "c_new", ref, name, memo, external_id: w.ext, emails: [...w.emails], phones: [...w.phones] };
  const r: Rec = { id: ref, name, memo, external_id: w.ext, email: new Set(w.emails), phone: new Set(w.phones), op };
  idx.add(r);
  return r;
}

// 이미 있는 고객(가상 포함)에 줄의 값을 합친다. 바뀐 칸이 없으면 false
function mergeInto(idx: Index, r: Rec, w: Who, name: string | null, memo: string | null, L: Locale): true | false | Bad {
  const patch: { name?: string; memo?: string; external_id?: string; emails: string[]; phones: string[] } = { emails: [], phones: [] };
  if (name && name !== r.name) patch.name = name;
  if (w.ext && w.ext !== r.external_id) {
    const other = idx.by.get(`x:${w.ext}`);
    if (other && other !== r) return { bad: t(L, "import.skip.externalConflict", { value: w.ext }) };
    patch.external_id = w.ext;
  }
  for (const e of w.emails) if (!r.email.has(e) && !idx.by.has(`e:${e}`)) patch.emails.push(e);
  for (const p of w.phones) if (!r.phone.has(p) && !idx.by.has(`p:${p}`)) patch.phones.push(p);
  if (memo && !(r.memo ?? "").includes(memo)) {
    const next = r.memo ? `${r.memo}\n${memo}` : memo;
    if (next.length > LEN.memo) return { bad: t(L, "import.skip.tooLong", { field: colLabel("contacts", "memo", L) }) };
    patch.memo = next;
  }
  if (!patch.name && !patch.memo && !patch.external_id && !patch.emails.length && !patch.phones.length) return false;
  if (patch.name) r.name = patch.name;
  if (patch.memo) r.memo = patch.memo;
  if (patch.external_id) { r.external_id = patch.external_id; idx.by.set(`x:${patch.external_id}`, r); }
  for (const e of patch.emails) { r.email.add(e); idx.by.set(`e:${e}`, r); }
  for (const p of patch.phones) { r.phone.add(p); idx.by.set(`p:${p}`, r); }
  const o = r.op;
  if (o) { // 이 파일이 만드는 새 고객: 새 고객 작업에 합친다
    if (patch.name) o.name = patch.name;
    if (patch.memo) o.memo = patch.memo;
    if (patch.external_id) o.external_id = patch.external_id;
    o.emails.push(...patch.emails); o.phones.push(...patch.phones);
  } else {
    const u = (r.upd ??= { t: "c_upd", id: r.id, emails: [], phones: [] });
    if (patch.name) u.name = patch.name;
    if (patch.memo) u.memo = patch.memo;
    if (patch.external_id) u.external_id = patch.external_id;
    u.emails.push(...patch.emails); u.phones.push(...patch.phones);
  }
  return true;
}

const skipOf = (file: ParsedFile, p: ParsedRow, reason: string): Skip => ({ row: p.row, reason, cells: file.cells.get(p.row) ?? [] });

// ---- 고객 계획 ----
// SQL contact_field_valid 와 같은 규칙. 어긋나도 cmd_import_chunk 가 틀린 값만 건너뛰므로 반영이 멈추지는 않는다
function fieldValid(d: Pick<FieldDef, "kind" | "options">, v: string): boolean {
  if (v.length > 2000) return false;
  switch (d.kind) {
    case "text": return true;
    case "number": return /^-?[0-9]+(\.[0-9]+)?$/.test(v);
    case "date": return /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
    case "select": return (d.options ?? []).includes(v);
    case "link": return /^https?:\/\/\S+$/i.test(v);
  }
}
const lc = (x: string) => x.trim().toLowerCase();
const hostOf = (o: string) => lc(o.replace(/^[a-z]+:\/\//i, "").replace(/[/?#].*$/, "").replace(/^www\./, ""));

// 사이트 이름, 표시 이름, 허용 도메인 중 하나로 사이트를 찾는다(대소문자 무시, 도메인은 www. 와 경로를 뺀다)
async function siteFinder(ws: string): Promise<{ ids: Set<string>; find: (v: string) => string | null }> {
  const ws_ = must(await db().from("widgets").select("id,name,display_name,allowed_origins").eq("workspace_id", ws)) as { id: string; name: string | null; display_name: string | null; allowed_origins: string[] | null }[];
  const by = new Map<string, string>();
  for (const w of [...ws_].reverse()) { // 같은 이름이면 앞 사이트가 이긴다
    for (const n of [w.name, w.display_name]) if (n?.trim()) by.set(lc(n), w.id);
    for (const o of w.allowed_origins ?? []) by.set(hostOf(o), w.id);
  }
  return { ids: new Set(ws_.map((w) => w.id)), find: (v) => by.get(lc(v)) ?? by.get(hostOf(v)) ?? null };
}

type Existing = { tags: Set<string>; values: Record<string, string>; sites: Set<string>; mailOff: boolean };
async function existingOf(ws: string, ids: string[]): Promise<Map<string, Existing>> {
  const [tg, fv] = await Promise.all([tagsOf(ws, ids), fieldValuesOf(ws, ids)]);
  const out = new Map<string, Existing>(ids.map((id) => [id, { tags: new Set((tg.get(id) ?? []).map((x) => lc(x.name))), values: fv.get(id) ?? {}, sites: new Set<string>(), mailOff: false }]));
  for (const b of batches(ids, 150)) {
    const r = must(await db().from("contact_sites").select("contact_id,widget_id").eq("workspace_id", ws).in("contact_id", b)) as { contact_id: string; widget_id: string }[];
    for (const x of r) out.get(x.contact_id)?.sites.add(x.widget_id);
    const off = must(await db().from("contacts").select("id").eq("workspace_id", ws).in("id", b).not("send_mail_off_at", "is", null)) as { id: string }[];
    for (const x of off) out.get(x.id)!.mailOff = true;
  }
  return out;
}

// 줄의 태그, 필드 값, 사이트를 고객 작업에 합친다. 이미 있는 고객이면 지금 있는 것과 같은 값은 뺀다. 바뀐 것이 있으면 true
function addExtras(r: Rec, x: Full, ex: Existing | undefined): boolean {
  const o: Extras = r.op ?? r.upd ?? {};
  const had = (): Full => ({ tags: o.tags ?? [], fields: o.fields ?? {}, sites: o.sites ?? [], consents: o.consents ?? [], mail_off: o.mail_off });
  const cur = had();
  const tags = x.tags.filter((n) => !ex?.tags.has(lc(n)) && !cur.tags.some((y) => lc(y) === lc(n)));
  const fields = Object.entries(x.fields).filter(([k, v]) => (ex?.values[k] ?? cur.fields[k]) !== v);
  const sites = x.sites.filter((w) => !ex?.sites.has(w) && !cur.sites.includes(w));
  // 동의는 이력에 추가만 하므로 같은 항목, 시각, 상태가 이미 작업에 있는 것만 뺀다
  const consents = x.consents.filter((c) => !cur.consents.some((y) => y.item_id === c.item_id && y.at === c.at && y.kind === c.kind));
  const mail = x.mail_off && !ex?.mailOff && !cur.mail_off ? x.mail_off : undefined; // 이미 끈 고객과 이 파일에서 이미 끈 줄은 건너뛴다
  if (!tags.length && !fields.length && !sites.length && !consents.length && !mail) return false;
  const tgt = (r.op ?? (r.upd ??= { t: "c_upd", id: r.id, emails: [], phones: [] })) as Extras;
  tgt.tags = [...cur.tags, ...tags]; tgt.fields = { ...cur.fields, ...Object.fromEntries(fields) }; tgt.sites = [...cur.sites, ...sites]; if (consents.length) tgt.consents = [...cur.consents, ...consents]; if (mail) tgt.mail_off = mail;
  return true;
}

// 과거 동의 이관 열을 줄마다 읽는다. 열이 없거나 칸이 모두 비면 null, 틀렸으면 사유(문자열), 맞으면 ConsentOp
const nrmWord = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "");
const GRANT = new Set(["동의", "동의함", "granted", "grant", "agree", "agreed", "y", "yes", "o"]);
const WITHDRAW = new Set(["철회", "철회함", "withdrawn", "withdraw", "revoked", "revoke", "n", "no", "x"]);
async function consentReader(ws: string, file: ParsedFile, L: Locale, tz: string): Promise<(v: Record<string, string>) => ConsentOp | string | null> {
  if (!["consent_item", "consent_status", "consent_at", "consent_version"].some((k) => k in file.cols)) return () => null;
  const [items, texts] = await Promise.all([
    db().from("consent_items").select("id,name").eq("workspace_id", ws),
    db().from("consent_texts").select("id,item_id,version,effective_on,seq").eq("workspace_id", ws),
  ]);
  const byName = new Map((must(items) as { id: string; name: string }[]).map((i) => [nrmWord(i.name), i.id]));
  const ver = new Map((must(texts) as { id: string; item_id: string; version: string; effective_on: string; seq: number }[]).map((x) => [`${x.item_id}|${x.version || versionName(x.effective_on, x.seq)}`, x.id]));
  const now = Date.now();
  return (v) => {
    const [item, status, at, version] = [v.consent_item ?? "", v.consent_status ?? "", v.consent_at ?? "", v.consent_version ?? ""];
    if (!item && !status && !at && !version) return null;
    if (!item || !status || !at) return t(L, "import.skip.consentIncomplete");
    const id = byName.get(nrmWord(item));
    if (!id) return t(L, "import.skip.consentItem", { value: item.slice(0, 40) });
    const k = nrmWord(status), kind = GRANT.has(k) ? "granted" : WITHDRAW.has(k) ? "withdrawn" : null;
    if (!kind) return t(L, "import.skip.consentStatus", { value: status.slice(0, 20) });
    const iso = parseLocalTime(at, tz);
    if (!iso) return t(L, "import.skip.consentTime", { value: at.slice(0, 30) });
    if (Date.parse(iso) > now) return t(L, "import.skip.consentFuture", { value: at.slice(0, 30) });
    let text_id: string | null = null;
    if (version) { text_id = ver.get(`${id}|${version.trim()}`) ?? null; if (!text_id) return t(L, "import.skip.consentVersion", { value: version.slice(0, 30) }); }
    return { item_id: id, kind, at: iso, text_id };
  };
}

// 스티비 광고성 정보 수신 동의를 marketing_email 항목 동의로 읽는다. 동의함+수신동의일 -> granted, 수신거부일 -> withdrawn, 둘 다 있으면 늦은 쪽.
// 동의함인데 수신동의일이 비면 구독일, 마지막 업데이트일, 가져온 시각 순으로 쓰고 증빙에 그 사실과 쓴 열 이름을 남긴다. 문구 버전은 비운다
const NO_DATE = "스티비에서 옮김, 수신동의일 없음";
function stibeeConsent(sb: Stibee, header: string[], item: string, L: Locale, tz: string) {
  const now = Date.now();
  return (cells: string[]): ConsentOp | string | null => {
    const cell = (i: number | null) => (i === null ? "" : (cells[i] ?? "").trim());
    const k = nrmWord(cell(sb.ad));
    const agree = GRANT.has(k), refuse = WITHDRAW.has(k) || ["거부", "거부함", "수신거부"].includes(k);
    if (!agree && !refuse) return null;
    const time = (s: string): string | null => parseLocalTime(s, tz);
    const bad = (s: string) => t(L, "import.skip.consentTime", { value: s.slice(0, 30) });
    const future = (s: string) => t(L, "import.skip.consentFuture", { value: s.slice(0, 30) });
    const stamp = (s: string): { iso: string } | string => { const iso = time(s); return !iso ? bad(s) : Date.parse(iso) > now ? future(s) : { iso }; };
    const on = cell(sb.adAt), off = cell(sb.adOff);
    let onAt: string | null = null, offAt: string | null = null, via = "";
    if (on) { const r = stamp(on); if (typeof r === "string") return r; onAt = r.iso; }
    if (off) { const r = stamp(off); if (typeof r === "string") return r; offAt = r.iso; }
    if (agree && !onAt) { // 수신동의일 없이 동의함: 구독일, 마지막 업데이트일, 가져온 시각 순
      for (const i of [sb.sub, sb.at]) { const v = cell(i); const iso = v ? time(v) : null; if (iso && Date.parse(iso) <= now) { onAt = iso; via = header[i!].replace(/^\uFEFF/, "").trim(); break; } }
      if (!onAt) { onAt = new Date(now).toISOString(); via = "가져온 시각"; }
    }
    if (refuse && !offAt) { const v = cell(sb.at); const iso = v ? time(v) : null; offAt = iso && Date.parse(iso) <= now ? iso : new Date(now).toISOString(); }
    if (onAt && (!offAt || Date.parse(onAt) > Date.parse(offAt))) return { item_id: item, kind: "granted", at: onAt, text_id: null, ...(via ? { meta: { path: "스티비 가져오기", evidence: `${NO_DATE} (${via})` } } : {}) };
    return { item_id: item, kind: "withdrawn", at: offAt!, text_id: null };
  };
}

async function planContacts(ws: string, file: ParsedFile, L: Locale, fileName: string, tz: string, opts: PlanOpts = {}): Promise<Plan> {
  const skips: Skip[] = [], ok: { p: ParsedRow; w: Who; memo: string; x: Full }[] = [];
  const consentOf = await consentReader(ws, file, L, tz);
  const [defs, tagList, sf] = await Promise.all([listFieldDefs(ws), listTags(ws), siteFinder(ws)]);
  const defBy = new Map(defs.map((d) => [lc(d.name), d]));
  const fileSite = opts.site && sf.ids.has(opts.site) ? opts.site : null;
  // 스티비 파일의 광고 동의는 고른 사이트의 marketing_email 항목에 쌓인다. 사이트를 안 골랐거나 그 항목이 없으면 가져오기를 막는다
  let sbItem: string | null = null, blocked: "site" | "item" | null = null;
  if (file.stibee) {
    if (!fileSite) blocked = "site";
    else {
      const it = must(await db().from("consent_items").select("id").eq("workspace_id", ws).eq("widget_id", fileSite).eq("template_key", "marketing_email").limit(1)) as { id: string }[];
      sbItem = it[0]?.id ?? null;
      if (!sbItem) blocked = "item";
    }
  }
  const sbConsent = file.stibee && sbItem ? stibeeConsent(file.stibee, file.header, sbItem, L, tz) : null;
  // 이름을 모르는 열: 추가 필드 이름과 맞으면 그 필드, 아니면 고른 처리(새 필드, 메모에 붙이기, 건너뛰기. 기본은 건너뛰기)
  type XCol = { h: string; i: number; def?: FieldDef; to: "field" | "new_field" | "memo_append" | "skip" };
  const xcols: XCol[] = file.extras.map((e) => {
    const def = defBy.get(lc(e.h));
    if (def) return { ...e, def, to: "field" as const };
    const pick = opts.extra?.[e.h] ?? opts.extraDefault ?? "skip";
    if (file.stibee?.memo.has(e.i)) return { ...e, to: "memo_append" as const };
    return { ...e, to: pick === "field" && e.h.length <= 40 ? "new_field" as const : pick === "skip" ? "skip" as const : "memo_append" as const };
  });
  const siteMissing: { row: number; value: string }[] = [];
  for (const p of file.rows) {
    const w = whoOf(p.v, L);
    if (isBad(w)) { skips.push(skipOf(file, p, w.bad)); continue; }
    const name = p.v.name ?? "";
    let memo = p.v.memo ?? "";
    if (name.length > LEN.name) { skips.push(skipOf(file, p, t(L, "import.skip.tooLong", { field: colLabel("contacts", "name", L) }))); continue; }
    const cells = file.cells.get(p.row) ?? [];
    const x: Full = { tags: [], fields: {}, sites: [], consents: [] };
    // 스티비 파일에 구독 상태 열이 없으면 파일 전체 선택(수신거부했어요)을 줄마다 적용하고 시각은 그 줄의 마지막 업데이트일이다
    const fileOff = !!file.stibee && !("send_mail" in file.cols) && opts.mail === "off";
    if (fileOff && file.stibee!.at !== null) p.v.send_mail_off_at = (cells[file.stibee!.at] ?? "").trim();
    const sm = fileOff ? "off" : readSendMail(p.v.send_mail ?? "");
    if (sm === "bad") { skips.push(skipOf(file, p, t(L, "import.skip.sendMail", { value: (p.v.send_mail ?? "").slice(0, 20) }))); continue; }
    if (sm === "off") { // 안 받음 줄만 끈다. 받음과 빈 칸은 지금 값을 둔다
      const at = (p.v.send_mail_off_at ?? "").trim();
      const iso = at ? parseLocalTime(at, tz) : null;
      if (at && !iso) { skips.push(skipOf(file, p, t(L, "import.skip.mailOffTime", { value: at.slice(0, 30) }))); continue; }
      x.mail_off = { at: iso && Date.parse(iso) <= Date.now() ? iso : null }; // 미래 시각은 반영 시각으로 둔다
    }
    let bad: string | null = null;
    for (const c of xcols) {
      const v = (cells[c.i] ?? "").trim();
      if (!v || c.to === "skip") continue;
      if (c.to === "memo_append") memo = memo ? `${memo}\n${c.h}: ${v}` : `${c.h}: ${v}`;
      else if (c.def) { if (!fieldValid(c.def, v)) { bad = t(L, "import.skip.fieldValue", { field: c.h, value: v.slice(0, 40) }); break; } x.fields[c.def.id] = v; }
      else if (v.length > 2000) { bad = t(L, "import.skip.tooLong", { field: c.h }); break; }
      else x.fields[`n:${c.h}`] = v;
    }
    if (bad) { skips.push(skipOf(file, p, bad)); continue; }
    for (const n of (p.v.tags ?? "").split(/[,，]/).map((y) => y.trim()).filter(Boolean)) {
      if (n.length > 40) { bad = t(L, "import.skip.tooLong", { field: colLabel("contacts", "tags", L) }); break; }
      if (!x.tags.some((y) => lc(y) === lc(n))) x.tags.push(n);
    }
    if (bad) { skips.push(skipOf(file, p, bad)); continue; }
    const sv = (p.v.site ?? "").trim();
    if (sv) { // 내보내기가 쉼표로 이은 여러 사이트도 받는다. 통째로 먼저 찾고, 못 찾으면 쉼표로 쪼갠다
      const whole = sf.find(sv);
      for (const part of whole ? [sv] : sv.split(",").map((z) => z.trim()).filter(Boolean)) { const id = whole ?? sf.find(part); if (id) x.sites.push(id); else siteMissing.push({ row: p.row, value: part.slice(0, 80) }); }
    }
    else if (fileSite) x.sites.push(fileSite);
    const cs = sbConsent ? sbConsent(cells) : consentOf(p.v);
    if (typeof cs === "string") { skips.push(skipOf(file, p, cs)); continue; }
    if (cs) x.consents.push(cs);
    if (memo.length > LEN.memo) { skips.push(skipOf(file, p, t(L, "import.skip.tooLong", { field: colLabel("contacts", "memo", L) }))); continue; }
    if (!name && !hasWho(w)) { skips.push(skipOf(file, p, t(L, "import.skip.allEmpty"))); continue; }
    if (!hasWho(w)) { skips.push(skipOf(file, p, t(L, "import.skip.noKey"))); continue; } // 이름만으로는 같은 고객인지 알 수 없다
    ok.push({ p, w, memo, x });
  }
  const idx = await loadIndex(ws, { emails: ok.flatMap((x) => x.w.emails), phones: ok.flatMap((x) => x.w.phones), ext: ok.flatMap((x) => x.w.ext ? [x.w.ext] : []) });
  const known = await existingOf(ws, [...idx.recs.keys()]);
  const order: Rec[] = [], seen = new Set<Rec>();
  for (const { p, w, memo: memo0, x } of ok) {
    const name = p.v.name || null, memo = memo0 || null;
    const r = idx.find(w);
    if (!r) { const c = createContact(idx, w, name, memo); order.push(c); seen.add(c); addExtras(c, x, undefined); continue; }
    const m = mergeInto(idx, r, w, name, memo, L);
    if (isBad(m)) { skips.push(skipOf(file, p, m.bad)); continue; }
    const xc = addExtras(r, x, r.op ? undefined : known.get(r.id));
    if (m === false && !xc && !r.op) skips.push(skipOf(file, p, t(L, "import.skip.unchanged")));
    if ((m === true || xc) && !seen.has(r)) { seen.add(r); order.push(r); }
  }
  const ops: Op[] = order.map((r) => r.op ?? r.upd!).filter(Boolean);
  skips.sort((a, b) => a.row - b.row);
  const nNew = ops.filter((o) => o.t === "c_new").length;
  const have = new Set(tagList.map((y) => lc(y.name)));
  const newTagNames = new Map<string, string>(); // 소문자 키 -> 처음 나온 표기
  for (const n of ops.flatMap((o) => ("tags" in o ? o.tags ?? [] : []))) if (!have.has(lc(n)) && !newTagNames.has(lc(n))) newTagNames.set(lc(n), n.trim());
  const newTags = newTagNames;
  const colOf = new Map(Object.entries(file.cols).map(([k, i]) => [i, k]));
  const cols = file.header.map((h, i) => {
    const xc = xcols.find((c) => c.i === i);
    const hd = h.replace(/^﻿/, "").trim();
    return xc ? { header: hd, to: xc.to, ...(xc.def ? { field: xc.def.name } : {}) } : { header: hd, to: (colOf.get(i) as ContactColTo | undefined) ?? "skip" };
  }).filter((c) => c.header);
  const nMailOff = ops.reduce((n, o) => n + ("mail_off" in o && o.mail_off ? 1 : 0), 0);
  const nConsents = ops.reduce((n, o) => n + ("consents" in o ? o.consents?.length ?? 0 : 0), 0);
  const contact: ContactPreview = { cols, ...(nConsents ? { consents: nConsents } : {}), ...("send_mail" in file.cols || (file.stibee && opts.mail === "off") ? { mail_off: nMailOff } : {}), ...(file.stibee ? { stibee: { mail: opts.mail ?? null, ask: !("send_mail" in file.cols), consent: nConsents, no_date: ops.reduce((n, o) => n + ("consents" in o ? o.consents?.filter((c) => c.meta).length ?? 0 : 0), 0), blocked, ad: [file.stibee.ad, file.stibee.adAt, file.stibee.adOff].flatMap((i) => i === null ? [] : [file.header[i].replace(/^\uFEFF/, "").trim()]) } } : {}), new_tags: newTags.size, new_tag_names: [...newTagNames.values()].slice(0, 20), unmatched_cols: xcols.filter((c) => !c.def).map((c) => c.h), site_missing: siteMissing.slice(0, 50), site_missing_total: siteMissing.length, site: fileSite };
  const summary: Summary = { kind: "contacts", rows: file.rows.length, new: nNew, updated: ops.length - nNew, skipped: skips.length, locked: await lockedOf(ws, nNew), conversations: 0, messages: 0, contacts_created: nNew, contact };
  return { v: 1, kind: "contacts", file_name: fileName, header: file.header, skips, chunks: batches(ops, CHUNK.contacts), summary };
}

// 고객별 잠금은 없어졌다(fd7e3f5c): 1,000명을 넘으면 워크스페이스가 잠길 뿐 새 고객은 그대로 들어간다. 미리보기와 결과의 locked 는 항상 0 이다
async function lockedOf(_ws: string, _nNew: number): Promise<number> {
  return 0;
}

// ---- 대화 기록 계획 ----
const nrm = (s: string) => s.toLowerCase().replace(/[\s_\-()]/g, "");
const labelSet = (key: string, extra: string[]) => new Set([...["ko", "en"].map((l) => nrm(t(l as Locale, key))), ...extra]);
const SENDER = { contact: labelSet("import.sender.contact", ["customer", "contact", "visitor"]), operator: labelSet("import.sender.operator", ["agent", "staff", "admin"]), note: labelSet("import.sender.note", ["note", "memo", "internal"]) };
const STATUS = { open: labelSet("import.status.open", ["open", "opened", "active"]), closed: labelSet("import.status.closed", ["closed", "close", "done", "resolved"]) };

async function operatorsOf(ws: string): Promise<Map<string, string>> {
  const ms = must(await db().from("memberships").select("account_id").eq("workspace_id", ws).eq("status", "active")) as { account_id: string }[];
  const m = new Map<string, string>();
  if (!ms.length) return m;
  const as = must(await db().from("accounts").select("id,name").in("id", ms.map((x) => x.account_id))) as { id: string; name: string | null }[];
  for (const a of as) if (a.name) m.set(nrm(a.name), a.id);
  return m;
}

async function planConversations(ws: string, file: ParsedFile, L: Locale, fileName: string, tz: string): Promise<Plan> {
  type Line = { p: ParsedRow; w: Who; s: "contact" | "operator" | "note"; at: string; body: string; status: "open" | "closed" | null };
  const skips: Skip[] = [], groups = new Map<string, Line[]>();
  for (const p of file.rows) {
    const key = p.v.conv ?? "";
    if (!key) { skips.push(skipOf(file, p, t(L, "import.skip.noConv"))); continue; }
    const w = whoOf(p.v, L);
    if (isBad(w)) { skips.push(skipOf(file, p, w.bad)); continue; }
    const sn = nrm(p.v.sender ?? "");
    const s = SENDER.contact.has(sn) ? "contact" : SENDER.operator.has(sn) ? "operator" : SENDER.note.has(sn) ? "note" : null;
    if (!s) { skips.push(skipOf(file, p, t(L, "import.skip.sender", { value: p.v.sender ?? "" }))); continue; }
    const at = parseLocalTime(p.v.at ?? "", tz);
    if (!at) { skips.push(skipOf(file, p, t(L, "import.skip.time", { value: p.v.at ?? "" }))); continue; }
    const body = p.v.body ?? "";
    if (!body) { skips.push(skipOf(file, p, t(L, "import.skip.bodyEmpty"))); continue; }
    if (body.length > LEN.body) { skips.push(skipOf(file, p, t(L, "import.skip.tooLong", { field: colLabel("conversations", "body", L) }))); continue; }
    const st = (p.v.status ?? "").trim();
    const status = !st ? null : STATUS.open.has(nrm(st)) ? "open" : STATUS.closed.has(nrm(st)) ? "closed" : "bad";
    if (status === "bad") { skips.push(skipOf(file, p, t(L, "import.skip.status", { value: st }))); continue; }
    (groups.get(key) ?? groups.set(key, []).get(key)!).push({ p, w, s, at, body, status });
  }
  // 고객: 대화마다 처음으로 고객 값이 있는 줄의 값. 값이 하나도 없는 대화는 통째로 건너뛴다
  const whoOfGroup = new Map<string, Who>();
  for (const [k, ls] of groups) { const w = ls.map((l) => l.w).find(hasWho); if (w) whoOfGroup.set(k, w); }
  for (const [k, ls] of groups) if (!whoOfGroup.has(k)) { ls.forEach((l) => skips.push(skipOf(file, l.p, t(L, "import.skip.noCustomer")))); groups.delete(k); }
  const all = [...whoOfGroup.values()];
  const idx = await loadIndex(ws, { emails: all.flatMap((w) => w.emails), phones: all.flatMap((w) => w.phones), ext: all.flatMap((w) => w.ext ? [w.ext] : []) });
  const ops = await operatorsOf(ws);
  type Unit = Op[];
  const units: Unit[] = [], unitOf = new Map<string, Unit>();
  let nConv = 0, nMsg = 0, created = 0;
  for (const [k, ls] of groups) {
    const w = whoOfGroup.get(k)!;
    let r = idx.find(w);
    if (!r) { r = createContact(idx, w, null, null); created++; const u: Unit = [r.op!]; units.push(u); unitOf.set(r.id, u); }
    const sorted = [...ls].sort((a, b) => a.at.localeCompare(b.at));
    const msgs = sorted.map((l) => ({
      s: l.s === "contact" ? "contact" as const : "operator" as const, k: l.s === "note" ? "note" as const : "message" as const,
      a: l.s === "contact" ? null : ops.get(nrm(l.p.v.operator ?? "")) ?? null, b: l.body, at: l.at,
    }));
    const status = ls.map((l) => l.status).find(Boolean) ?? "open";
    const conv: Op = { t: "conv", contact: r.id, status, msgs };
    const u = unitOf.get(r.id) ?? (units.push([]), units[units.length - 1]);
    unitOf.set(r.id, u); u.push(conv);
    nConv++; nMsg += msgs.length;
  }
  // 첫 대화 미리 보기(열이 제대로 읽혔는지 확인용), 잠기는 새 고객의 대화 수
  const fmtAt = (iso: string) => new Intl.DateTimeFormat(L === "en" ? "en-US" : "ko-KR", { timeZone: tz, month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const [fk, fls] = [...groups.entries()][0] ?? [];
  let first: FirstConv | undefined;
  if (fk !== undefined) {
    const fr = idx.find(whoOfGroup.get(fk)!);
    const sorted = [...fls].sort((a, b) => a.at.localeCompare(b.at));
    first = {
      conv: fk, name: fr?.name || [...(fr?.email ?? [])][0] || [...(fr?.phone ?? [])][0] || fr?.external_id || "",
      status: t(L, `import.status.${fls.map((l) => l.status).find(Boolean) ?? "closed"}`),
      msgs: sorted.slice(0, 3).map((l) => ({ who: l.s === "contact" ? t(L, "import.sender.contact") : l.s === "note" ? t(L, "import.sender.note") : l.p.v.operator || t(L, "import.sender.operator"), at: fmtAt(l.at), body: l.body.replace(/\s+/g, " ").slice(0, 80) })),
    };
  }
  const lockedN = await lockedOf(ws, created);
  const newRefs = units.map((u) => u[0]).filter((o): o is Extract<Op, { t: "c_new" }> => o.t === "c_new").map((o) => o.ref);
  const lockedRefs = new Set(newRefs.slice(newRefs.length - lockedN));
  const lockedConvs = units.filter((u) => u[0].t === "c_new" && lockedRefs.has((u[0] as Extract<Op, { t: "c_new" }>).ref)).reduce((n, u) => n + u.filter((o) => o.t === "conv").length, 0);
  // 새 고객 작업과 그 고객의 대화는 같은 조각에 둔다(참조가 조각을 넘지 못한다)
  const chunks: Op[][] = [];
  let cur: Op[] = [], curMsgs = 0;
  for (const u of units) {
    const n = u.reduce((s, o) => s + (o.t === "conv" ? o.msgs.length : 0), 0);
    if (cur.length && curMsgs + n > CHUNK.messages) { chunks.push(cur); cur = []; curMsgs = 0; }
    cur.push(...u); curMsgs += n;
  }
  if (cur.length) chunks.push(cur);
  skips.sort((a, b) => a.row - b.row);
  const summary: Summary = { kind: "conversations", rows: file.rows.length, new: nConv, updated: 0, skipped: skips.length, locked: lockedN, locked_conversations: lockedConvs, first, conversations: nConv, messages: nMsg, contacts_created: created };
  return { v: 1, kind: "conversations", file_name: fileName, header: file.header, skips, chunks, summary };
}

// 파일 -> 계획. 오류는 머리글이나 크기 같은 파일 전체 문제(사람이 파일을 고쳐 다시 올린다)
export async function buildPlan(ws: string, kind: TableKind, text: string, L: Locale, fileName = "", tz = "Asia/Seoul", opts: PlanOpts = {}): Promise<Plan | PlanFail> {
  const file = readImport(kind, text);
  if (isParseError(file)) {
    return { error: file.error, message: t(L, `import.err.${file.error}`, { columns: file.columns ?? "", limit: String(file.limit ?? "") }) };
  }
  return kind === "contacts" ? planContacts(ws, file, L, fileName, tz, opts) : planConversations(ws, file, L, fileName, tz);
}
export const isFail = (x: Plan | PlanFail): x is PlanFail => "error" in x;

// ---- 설문 응답 계획 ----
// 형식은 설문마다 만드는 템플릿 하나뿐이다: 제출 시각 열 + 질문마다 한 열. 머리글은 질문 이름이나 키(한글, 영어 모두).
const SUBMIT_HEADS = new Set([...["ko", "en"].map((l) => nrm(t(l as Locale, "import.form.submittedAt"))), "submittedat", "submitted", "timestamp", "date"]);
const qName = (q: QuestionRow) => q.label || q.key;

export async function formQuestions(formId: string): Promise<QuestionRow[]> {
  return must(await db().from("form_questions").select(QUESTION_COLS).eq("form_id", formId).order("position")) as QuestionRow[];
}

// 템플릿: 한글이면 질문 이름, 영어면 키를 머리글로 쓰고 "(예시)" 두 줄을 둔다
export function formTemplateCsv(qs: QuestionRow[], L: Locale): string {
  const pre = t(L, "import.sample.prefix");
  const part = (k: string, n: 1 | 2) => t(L, `import.form.ex.${k}`).split("|")[n - 1] ?? "";
  const cell = (q: QuestionRow, n: 1 | 2) => {
    const o = Array.isArray(q.options) ? q.options.map(String) : [];
    switch (q.kind) {
      case "name": case "email": case "phone": return part(q.kind, n);
      case "single_choice": return o[n - 1] ?? o[0] ?? "";
      case "multi_choice": return n === 1 ? o[0] ?? "" : o.slice(0, 2).join("|");
      default: return part("text", n);
    }
  };
  const row = (n: 1 | 2) => [`${pre} ${n === 1 ? "2026-11-27 13:52" : "2026-11-28 09:30"}`, ...qs.map((q) => cell(q, n))];
  return toCsv([[t(L, "import.form.submittedAt"), ...qs.map((q) => (L === "en" ? q.key : qName(q)))], row(1), row(2)]);
}

const PHONE_OK = (p: string | null) => !!p && !(p.startsWith("+82") && p.length < 11);

// 한 줄의 답을 질문 규칙대로 검사한다. 틀리면 이유 문구
function checkRow(qs: QuestionRow[], get: (k: string) => string | undefined, L: Locale): { answers: Record<string, string | string[]> } | Bad {
  const answers: Record<string, string | string[]> = {};
  for (const q of qs) {
    const raw = (get(q.key) ?? "").trim(), field = qName(q);
    if (q.hidden) { if (raw) answers[q.key] = raw.slice(0, 1000); continue; }
    if (!raw) { if (q.required) return { bad: t(L, "import.skip.required", { field }) }; continue; }
    const opts = Array.isArray(q.options) ? q.options.map(String) : [];
    if (q.kind === "multi_choice") {
      const arr = [...new Set(raw.split("|").map((x) => x.trim()).filter(Boolean))];
      const off = arr.find((x) => x.length > 200 || (!q.allow_other && !opts.includes(x)));
      if (off !== undefined) return { bad: t(L, "import.skip.choice", { field, value: off.slice(0, 40) }) };
      if (q.max_choices && arr.length > q.max_choices) return { bad: t(L, "import.skip.maxChoices", { field }) };
      answers[q.key] = arr;
      continue;
    }
    if (raw.length > (q.kind === "single_choice" ? 200 : maxLen(q))) return { bad: t(L, "import.skip.tooLong", { field }) };
    if (q.kind === "email" && !normEmail(raw)) return { bad: t(L, "import.skip.emailFormat", { value: raw }) };
    if (q.kind === "phone" && !PHONE_OK(normPhone(raw))) return { bad: t(L, "import.skip.phoneFormat", { value: raw }) };
    if (q.kind === "single_choice" && !q.allow_other && !opts.includes(raw)) return { bad: t(L, "import.skip.choice", { field, value: raw.slice(0, 40) }) };
    answers[q.key] = raw;
  }
  return { answers };
}

export async function buildFormPlan(ws: string, formId: string, text: string, L: Locale, fileName = "", tz = "Asia/Seoul"): Promise<Plan | PlanFail> {
  const qs = await formQuestions(formId);
  const all = parseCsv(text);
  const hi = all.findIndex((r) => r.some((c) => c.trim()));
  const fail = (error: PlanFail["error"], columns = "", limit = 0): PlanFail => ({ error, message: t(L, `import.err.${error}`, { columns, limit: String(limit) }) });
  if (hi < 0) return fail("empty");
  const cols = new Map<string, number>(); // 질문 키 -> 열 번호
  let timeCol = -1;
  const byHead = new Map(qs.flatMap((q) => [[nrm(q.key), q.key], [nrm(qName(q)), q.key]] as [string, string][]).reverse()); // 같은 이름이면 앞 질문이 이긴다
  all[hi].forEach((h, i) => {
    if (SUBMIT_HEADS.has(nrm(h))) { if (timeCol < 0) timeCol = i; return; }
    const k = byHead.get(nrm(h));
    if (k && !cols.has(k)) cols.set(k, i);
  });
  const mappedQs = qs.filter((q) => cols.has(q.key));
  const mappedIdx = new Set([...cols.values(), ...(timeCol >= 0 ? [timeCol] : [])]);
  const unmapped = all[hi].map((h, i) => ({ h: h.trim(), i })).filter(({ h, i }) => h && !mappedIdx.has(i)).map(({ h }) => h);
  const missing = qs.filter((q) => q.required && !q.hidden && !cols.has(q.key)).map(qName);
  if (!cols.size || missing.length) return fail("missingColumn", (cols.size ? missing : [t(L, "import.form.submittedAt"), ...qs.map(qName)]).slice(0, 6).join(", "));
  const body = all.slice(hi + 1).map((c, i) => ({ c, row: i + 2 })).filter(({ c }) => c.some((x) => x.trim()) && !["ko", "en"].some((l) => (c.find((x) => x.trim()) ?? "").trim().startsWith(t(l as Locale, "import.sample.prefix"))));
  if (body.length > IMPORT_LIMITS.responses) return fail("tooManyRows", "", IMPORT_LIMITS.responses);

  const skips: Skip[] = [], ok: { answers: Record<string, string | string[]>; at: string; w: Who; name: string | null }[] = [];
  const now = new Date().toISOString();
  for (const { c, row } of body) {
    const skip = (reason: string) => skips.push({ row, reason, cells: c });
    const rawAt = timeCol >= 0 ? (c[timeCol] ?? "").trim() : "";
    const at = rawAt ? parseLocalTime(rawAt, tz) : now; // 비우면 가져온 시각
    if (!at) { skip(t(L, "import.skip.formTime", { value: rawAt })); continue; }
    const r = checkRow(qs, (k) => (cols.has(k) ? c[cols.get(k)!] : undefined), L);
    if (isBad(r)) { skip(r.bad); continue; }
    const emails: string[] = [], phones: string[] = [];
    let name: string | null = null;
    for (const q of qs) {
      const v = r.answers[q.key];
      if (typeof v !== "string") continue;
      if (q.kind === "email") emails.push(normEmail(v)!);
      else if (q.kind === "phone") phones.push(normPhone(v)!);
      else if (q.kind === "name" && !name && v.length <= LEN.name) name = v;
    }
    ok.push({ answers: r.answers, at, name, w: { emails: [...new Set(emails)], phones: [...new Set(phones)], ext: null } });
  }
  // 고객: 이메일이나 휴대폰 답으로 기존 고객을 찾고 없으면 새로 만든다. 기존 고객의 이름은 바꾸지 않고 새 연락처만 더한다. 답에 연락처가 없으면 고객 없이 응답만 둔다
  const idx = await loadIndex(ws, { emails: ok.flatMap((x) => x.w.emails), phones: ok.flatMap((x) => x.w.phones), ext: [] });
  const units = new Map<Rec | null, { r: Rec | null; ops: Op[] }>(); // 새 고객 작업과 그 고객의 응답은 같은 조각에 둔다
  const lone: Op[][] = [];
  for (const x of ok) {
    let r: Rec | null = null;
    if (hasWho(x.w)) {
      r = idx.find(x.w);
      if (!r) r = createContact(idx, x.w, x.name, null);
      else mergeInto(idx, r, x.w, null, null, L);
    }
    const op: Op = { t: "resp", contact: r?.id ?? null, answers: x.answers, submitted_at: x.at };
    if (!r) { lone.push([op]); continue; }
    let u = units.get(r);
    if (!u) units.set(r, (u = { r, ops: [] }));
    u.ops.push(op);
  }
  const grouped: Op[][] = [...units.values()].map(({ r, ops }) => { const head = r!.op ?? r!.upd; return head ? [head, ...ops] : ops; });
  const chunks: Op[][] = [];
  let cur: Op[] = [];
  for (const u of [...grouped, ...lone]) {
    if (cur.length && cur.length + u.length > CHUNK.responses) { chunks.push(cur); cur = []; }
    cur.push(...u);
  }
  if (cur.length) chunks.push(cur);
  const created = [...units.keys()].filter((r) => r?.op).length;
  skips.sort((a, b) => a.row - b.row);
  const f0 = ok[0];
  const atLabel = f0 && new Intl.DateTimeFormat("ko-KR", { timeZone: tz, month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(f0.at));
  const first_resp = f0 && { at: atLabel!, name: f0.name, answers: mappedQs.filter((q) => q.kind !== "name" && f0.answers[q.key] !== undefined).map((q) => ({ label: qName(q), value: [f0.answers[q.key]].flat().join(", ").slice(0, 200) })) };
  const summary: Summary = { form_cols: { mapped: mappedQs.map(qName), unmapped, time: timeCol >= 0 }, first_resp, kind: "form_responses", rows: body.length, new: ok.length, updated: 0, skipped: skips.length, locked: await lockedOf(ws, created), conversations: 0, messages: 0, contacts_created: created, responses: ok.length };
  return { v: 1, kind: "form_responses", form_id: formId, file_name: fileName, header: all[hi], skips, chunks, summary };
}

// 고객 템플릿에 더할 추가 필드 이름(순서대로)
export async function contactFieldNames(ws: string): Promise<string[]> {
  return (await listFieldDefs(ws)).map((d) => d.name);
}

// 템플릿과 내보내기 머리글의 언어: 워크스페이스 위젯 언어(en 이면 영어, 그 밖에는 ko)
export async function importLocale(ws: string): Promise<Locale> {
  const w = must(await db().from("workspaces").select("widget_locale").eq("id", ws).maybeSingle()) as { widget_locale: string | null } | null;
  return w?.widget_locale === "en" ? "en" : "ko";
}

export async function workspaceTz(ws: string): Promise<string> {
  const w = must(await db().from("workspaces").select("business_hours").eq("id", ws).maybeSingle()) as { business_hours: { tz?: string } | null } | null;
  return w?.business_hours?.tz || "Asia/Seoul";
}

// 건너뛴 줄 CSV: 원래 열 + "건너뛴 이유". 내보내기와 같은 csvCell 규칙(엑셀 수식 막기)
export function skipsCsv(plan: Pick<Plan, "header" | "skips">, L: Locale): string {
  return toCsv([[...plan.header, t(L, "import.skipReasonCol")], ...plan.skips.map((s) => [...s.cells, s.reason])]);
}

// ---- 저장소의 계획 ----
const planPath = (ws: string, token: string) => `${ws}/imports/${token}.json`;
export const tokenOk = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);

export async function savePlan(ws: string, token: string, plan: Plan) {
  const r = await db().storage.from("attachments").upload(planPath(ws, token), Buffer.from(JSON.stringify(plan)), { contentType: "application/json", upsert: false });
  if (r.error) throw new Error(`import plan: ${r.error.message}`);
}
export async function loadPlan(ws: string, token: string): Promise<Plan | null> {
  const r = await db().storage.from("attachments").download(planPath(ws, token));
  if (r.error || !r.data) return null;
  return JSON.parse(await r.data.text()) as Plan;
}
export async function dropPlan(ws: string, token: string) {
  await db().storage.from("attachments").remove([planPath(ws, token)]);
}

// import.previewed: 개인정보 없이 수만 남긴다(미리보기는 상태를 바꾸지 않아 이벤트만 쓴다)
export async function emitPreviewed(ws: string, actor: { type: string; id: string }, via: "console" | "mcp", s: Summary) {
  await rpc("emit_event", { p_ws: ws, p_type: "import.previewed", p_agg_type: "workspace", p_agg_id: ws, p_actor: actor,
    p_payload: { kind: s.kind, via, rows: s.rows, new: s.new, updated: s.updated, skipped: s.skipped, locked: s.locked, visibility: "internal" } });
}

// ---- 반영 ----
export type ApplyStep = { import_id: string; n: number; total: number; done: boolean; counts?: Record<string, number> };

// 조각 n(0부터)을 반영한다. 0번이면 가져오기를 시작하고(import_id 발급), 마지막 조각이면 끝낸다(import.applied)
export async function applyChunk(a: { ws: string; account: string; via: "console" | "mcp"; plan: Plan; importId: string | null; n: number }): Promise<ApplyStep> {
  const blocked = a.plan.summary.contact?.stibee?.blocked;
  if (blocked) throw new Error(`import_blocked:${blocked === "site" ? "site_missing" : "item_missing"}`);
  const total = Math.max(a.plan.chunks.length, 1);
  let id = a.importId;
  if (a.n === 0 && !id) id = await rpc<string>("cmd_import_begin", { p_account: a.account, p_ws: a.ws, p_kind: a.plan.kind, p_file: a.plan.file_name, p_via: a.via, p_form: a.plan.form_id ?? null });
  if (!id) throw new Error("import_not_found");
  await rpc("cmd_import_chunk", { p_account: a.account, p_import: id, p_chunk: a.n, p_ops: a.plan.chunks[a.n] ?? [] });
  const done = a.n >= total - 1;
  let counts: Record<string, number> | undefined;
  if (done) {
    try { counts = await rpc<Record<string, number>>("cmd_import_finish", { p_account: a.account, p_import: id, p_skipped: a.plan.skips.length }); }
    catch (e) { // 마지막 조각을 다시 보낸 경우: 이미 끝난 가져오기의 결과를 돌려준다
      if ((e as Error).message !== "import_not_running") throw e;
      counts = (await belongsTo(a.ws, id))?.counts;
    }
  }
  return { import_id: id, n: a.n, total, done, counts };
}

// 한 번에 끝까지(MCP). 사람 화면은 조각마다 요청한다
export async function applyAll(ws: string, account: string, via: "console" | "mcp", plan: Plan): Promise<Record<string, number>> {
  let id: string | null = null, last: ApplyStep | null = null;
  for (let n = 0; n < Math.max(plan.chunks.length, 1); n++) { last = await applyChunk({ ws, account, via, plan, importId: id, n }); id = last.import_id; }
  return { ...(last!.counts ?? {}), import_id: id } as unknown as Record<string, number>;
}

export async function belongsTo(ws: string, importId: string) {
  return must(await db().from("imports").select("id,kind,form_id,status,counts,created_at,applied_at").eq("id", importId).eq("workspace_id", ws).maybeSingle()) as
    { id: string; kind: ImportKind; form_id: string | null; status: string; counts: Record<string, number>; created_at: string; applied_at: string | null } | null;
}

export async function undoImport(ws: string, account: string, importId: string) {
  return rpc<Record<string, number>>("cmd_import_undo", { p_account: account, p_import: importId });
}

// 설정 화면의 "최근 가져오기"
export type RecentImport = { id: string; kind: ImportKind; counts: Record<string, number>; at: string; undoable: boolean };
// 설정 화면의 데이터 가져오기(고객, 대화)만 본다. 설문 응답 가져오기는 그 설문 응답 화면 몫이다
export async function recentImport(ws: string): Promise<RecentImport | null> {
  const r = must(await db().from("imports").select("id,kind,counts,applied_at,created_at").eq("workspace_id", ws).eq("status", "applied").in("kind", ["contacts", "conversations"]).order("created_at", { ascending: false }).limit(1)) as
    { id: string; kind: ImportKind; counts: Record<string, number>; applied_at: string | null; created_at: string }[];
  const x = r[0];
  if (!x) return null;
  const at = x.applied_at ?? x.created_at;
  return { id: x.id, kind: x.kind, counts: x.counts, at, undoable: Date.now() - Date.parse(at) < IMPORT_UNDO_MS };
}

// 끝내지 않은 계획 파일을 하루 뒤 지운다(파기 크론). 지운 수를 돌려준다
export async function purgeStalePlans(): Promise<number> {
  let n = 0;
  const top = await db().storage.from("attachments").list("", { limit: 1000 });
  for (const d of (top.data ?? []).filter((x) => !x.id)) {
    const l = await db().storage.from("attachments").list(`${d.name}/imports`, { limit: 1000 });
    const old = (l.data ?? []).filter((f) => f.id && Date.now() - Date.parse(f.created_at ?? "") > 24 * 3600_000).map((f) => `${d.name}/imports/${f.name}`);
    if (old.length) { await db().storage.from("attachments").remove(old); n += old.length; }
  }
  return n;
}
