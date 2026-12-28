import "server-only";
import { IMPORT_UNDO_MS, PLAN_TTL_MS, importOf, writeResult, type StoredPlan, type StoredSend } from "./import-store";
export { IMPORT_UNDO_MS, tokenOk } from "./import-store";
import { db, must, readAll, rpc } from "./db";
import { loadPlanTable } from "./plan-load";
import { planLimit, type PlanRef } from "./plan-table";
import { planSendImport, type SendPlan } from "./import-send";
import { t, type Locale } from "./i18n";
import { normEmail, normPhone } from "./identity";
import { IMPORT_LIMITS, isParseError, parseCsv, parseLocalTime, readImport, readSendMail, hasOffAt, toCsv, colLabel, type ImportKind, type ParsedFile, type ParsedRow, type TableKind } from "./import-csv";
import { maxLen, QUESTION_COLS, type QuestionRow } from "./form-submit";
import { listFieldDefs, listTags, type FieldDef } from "./lead";
import { LEN, addExtras, batches, createContact, existingOf, isBad, lc, loadIndex, mergeInto, type Bad, type Rec, type Who } from "./import-match";
import type { PlanView } from "./import-ask";
import { loadConsentReader, type Answers, type Dropped, type ImportCan, type SetupOp } from "./import-consent";

// 데이터 가져오기 서버 쪽. 미리보기와 반영은 같은 계획(plan)을 쓴다: 파일 전체를 한 번에 읽고 기존 고객 색인과 맞춰 작업(ops)을 만들면,
// 미리보기는 그 수를 보여 주고 반영은 같은 작업을 조각으로 나눠 cmd_import_chunk 에 넘긴다(한 트랜잭션 단위).
// 올린 파일과 계획의 보관, 이어서 하기, 파기는 import-store.ts 가 한다.

// 지난 발송(sends)은 계획의 모양이 달라 ImportKind 에 넣지 않는다. imports.kind 와 권한에서만 함께 다룬다
export const IMPORT_PERM: Record<ImportKind | "sends", string> = { contacts: "contact.edit", conversations: "workspace.settings", form_responses: "form.manage", sends: "send.write" };
const CHUNK = { contacts: 200, messages: 1000, responses: 500 };

type Idents = { emails: string[]; phones: string[] };
// tags: 태그 이름, fields: { 필드 id 또는 'n:<새 필드 이름>': 값 }, sites: 사이트 id(cmd_import_chunk 가 읽는다. 20261206040000)
// consents: 과거 동의 이관. cmd_import_chunk 가 import_apply_extras 로 cmd_consent(source=import) 에 넘긴다(20261216020000)
// item_ref, text_ref: setup 작업이 만들 항목과 문구. at_missing: 철회한 날이 없어 가져온 시각을 썼다. history_only: 거부한 고객(이번에 발송 메일을 끄는 고객 포함)의 동의(미리 보기용 표시, DB 는 스스로 정한다)
export type ConsentOp = { item_id?: string; item_ref?: string; kind: "granted" | "withdrawn"; at: string; at_missing?: true; text_id: string | null; text_ref?: string; history_only?: true; meta: { path?: string; date_column?: string; version_name?: string; subject_ip?: string } };
// mail_off: 발송 메일 안 받음으로 넣는다. at 은 '메일 끈 시각'(없으면 null: cmd_import_chunk 가 반영 시각을 쓴다). 이미 끈 고객은 DB 가 그대로 둔다(20261223070000)
export type MailOff = { at: string | null };
export type Extras = { tags?: string[]; fields?: Record<string, string>; sites?: string[]; consents?: ConsentOp[]; mail_off?: MailOff };
export type Full = Required<Omit<Extras, "mail_off">> & Pick<Extras, "mail_off">;
export type Op =
  | SetupOp // 0번 조각의 첫 작업: 없는 약관 항목과 붙여넣은 문구를 만든다
  | ({ t: "c_new"; ref: string; name: string | null; memo: string | null; external_id: string | null } & Idents & Extras)
  // fill: 빈칸만 채운다(고객 가져오기). memo_add 는 덧붙일 글이고 memo 는 덧붙인 뒤의 글 전체다
  | ({ t: "c_upd"; id: string; fill?: true; name?: string; memo?: string; memo_add?: string; external_id?: string } & Idents & Extras)
  | { t: "c_same"; id: string } // 이미 있고 바뀌는 것이 없는 고객
  | { t: "resp"; contact: string | null; answers: Record<string, string | string[]>; submitted_at: string; no_time?: true }
  | { t: "conv"; contact: string; status: "open" | "closed"; widget_id?: string; msgs: { s: "contact" | "operator"; k: "message" | "note"; a: string | null; b: string; at: string }[] };
// imported: 동의만 빼고 고객은 가져온 줄(지금 화면의 목록에 이유를 보이려고 넣는다). 건너뛴 수로는 세지 않는다
export type Skip = { row: number; reason: string; cells: string[]; imported?: true };
export type FirstConv = { conv: string; name: string; status: string; msgs: { who: string; at: string; body: string; note: boolean }[] };
export type ContactLimit = { over: boolean; after: number; max: number | null };
// 고객 파일 미리보기: 열마다 들어가는 곳(to), 새로 만들 태그 수, 맞는 필드가 없는 열, 사이트를 못 찾은 줄
export type ContactColTo = "name" | "email" | "phone" | "external_id" | "memo" | "site" | "tags" | "send_mail" | "send_mail_off_at" | "consent_item" | "consent_status" | "consent_at" | "consent_version" | "consent" | "field" | "new_field" | "memo_append" | "skip";
export type ContactPreview = { stibee?: { mail: "on" | "off" | null; ask: boolean; consent: number; no_date: number; blocked: "site" | null; ad: string[] }; cols: { header: string; to: ContactColTo; field?: string }[]; consents?: number; items_new?: string[]; opted_out?: number; mail_off?: number; new_tags: number; new_tag_names: string[]; unmatched_cols: string[]; site_missing: { row: number; value: string }[]; site_missing_total: number; site: string | null };
export type ExtraChoice = "field" | "memo" | "skip";
// answers: 질문의 답(계약 docs/import.md 2절). 주지 않으면 질문하지 않는 지금 화면의 방식이다. can: 올린 사람의 권한
// probe: 질문과 숫자(import-ask.ts)가 계획을 만들며 알게 된 것을 받는다. 계획에는 담지 않는다
export type PlanOpts = { answers?: Answers; can?: ImportCan; mail?: "on" | "off" | null; site?: string | null; extra?: Record<string, ExtraChoice>; extraDefault?: ExtraChoice; probe?: (p: PlanProbe) => void }; // site: 파일 전체 사이트 id, extra: 맞는 필드가 없는 열 이름 -> 처리(기본 건너뛰기)
export type ContactXCol = { h: string; i: number; def?: FieldDef; to: "field" | "new_field" | "memo_append" | "skip" };
export type PlanProbe = {
  file: ParsedFile; xcols: ContactXCol[]; defs: FieldDef[];
  person: Map<number, string>; // 가져오는 줄 -> 사람(기존 고객 id 나 새 고객 ref)
  existing: Set<ConsentOp>;    // DB 가 이미 있다고 넣지 않을 동의
  noDate: Set<number>;         // 동의했지만 동의한 날이 빈 광고 수신 줄
  noConsent: Set<number>; mailOff: Set<number>; // 동의를 뺀 줄, 발송 메일 안 받음으로 적힌 줄
  itemInfo: (ref: string) => { key: string | null; terms: boolean };
};
export type Summary = { contact?: ContactPreview; first?: FirstConv; locked_conversations?: number; conversations_existing?: number; limit?: ContactLimit; kind: ImportKind; rows: number; new: number; updated: number; skipped: number; locked: number; conversations: number; messages: number; contacts_created: number; responses?: number; form_cols?: { mapped: string[]; unmapped: string[]; time: boolean }; first_resp?: { at: string; name: string | null; answers: { label: string; value: string }[] }; contacts_existing?: number; existing_responses?: number; first_row?: FirstRowCol[] };
// 미리 보기 표의 시각. 문의와 응답이 같은 꼴로 보인다(ko: 2025. 11. 3. 10:12)
const previewAt = (L: Locale, tz: string) => (iso: string) => new Intl.DateTimeFormat(L === "en" ? "en-US" : "ko-KR", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

// 설문 응답 미리 보기의 첫 응답: 파일의 열 하나. 제출 시각 열은 submitted, 맞는 질문이 없는 열은 skip
export type FirstRowCol = { header: string; value: string; to: "submitted" | "question" | "skip"; to_label: string };
// no_consent: 동의 없이 가져오는 고객. dropped: 동의를 통째로 뺀 이유. no_date: 동의했지만 날짜가 빈 고객 줄 수. opted_out: 전에 거부해 이력으로만 남는 고객 수
export type ConsentPlan = { no_consent: { row: number; reason: string }[]; items_new: string[]; texts_new: number; dropped: Dropped | null; ad_unknown: boolean; no_date: number; opted_out: number; saved: number; existing: number };
// 결과 파일의 줄(고객 파일만). key: 파일의 이메일이나 휴대폰, who: 기존 고객 id 나 새 고객 ref(가져오지 않는 줄은 없다), why: 이유, c: 이 줄의 동의 [항목 id 나 ref, 종류, 시각]
export type ResultLine = { row: number; key: string; who?: string; why: string[]; c: [string, string, string][] };
export type Plan = { v: 1; lines?: ResultLine[]; locale?: Locale; consent?: ConsentPlan; unread?: { row: number; reason: string }[]; kind: ImportKind; form_id?: string; file_name: string; header: string[]; skips: Skip[]; chunks: Op[][]; summary: Summary };
export type PlanFail = { error: "empty" | "missingColumn" | "tooManyRows" | "tooLarge"; message: string };

// ---- 줄 검사 ----
const words = (s: string) => s.split(/\s+/).filter(Boolean);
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

async function planContacts(ws: string, file: ParsedFile, L: Locale, fileName: string, tz: string, opts: PlanOpts = {}): Promise<Plan> {
  const skips: Skip[] = [], ok: { p: ParsedRow; w: Who; memo: string; x: Full }[] = [];
  const legacy = !opts.answers, ans: Answers = opts.answers ?? { site: opts.site ?? undefined, enable_term: "skip", terms: "none" };
  const mailPick = ans.stibee_mail ?? opts.mail ?? null;
  const [defs, tagList, sf] = await Promise.all([listFieldDefs(ws), listTags(ws), siteFinder(ws)]);
  const defBy = new Map(defs.map((d) => [lc(d.name), d]));
  const fileSite = ans.site && sf.ids.has(ans.site) ? ans.site : null;
  // 사이트가 하나뿐이면 고르지 않아도 동의는 그 사이트의 것이다
  const consentSite = fileSite ?? (sf.ids.size === 1 ? [...sf.ids][0] : null);
  const blocked: "site" | null = legacy && file.stibee && !fileSite ? "site" : null; // 지금 화면은 스티비 파일의 사이트를 고르게 한다
  // 추가 필드 이름과 같은 열은 그 필드가 먼저다
  const known0 = new Set(Object.values(file.cols));
  const consentCols = file.columns.filter((c) => known0.has(c.i) || !defBy.has(lc(c.header)));
  const cr = await loadConsentReader({ ws, file, columns: consentCols, L, tz, answers: ans, can: opts.can ?? { term: false, settings: false }, fileSite: consentSite, joinTerms: !legacy });
  // 동의로 읽는 열은 처리를 묻지 않는다. 지금 화면에서는 동의를 뺄 때와, 쓰지 않는 가입일을 지금처럼 고를 수 있게 둔다
  const roleOf = new Map(consentCols.map((c) => [c.i, c.role]));
  const askable = (i: number) => { const role = roleOf.get(i) ?? "extra"; return role === "extra" || (legacy && (cr.dropped !== null || role === "joined_at")); };
  const isConsentCol = (i: number) => /^(ad|ad_at|ad_off_at|terms|terms_at|consent_.+)$/.test(roleOf.get(i) ?? "");
  // 이름을 모르는 열: 추가 필드 이름과 맞으면 그 필드, 아니면 고른 처리(새 필드, 메모에 붙이기, 건너뛰기. 기본은 건너뛰기)
  const xcols: ContactXCol[] = file.extras.filter((e) => defBy.has(lc(e.h)) || askable(e.i)).map((e) => {
    // 사람이 고른 처리가 이름이 같은 필드보다 먼저다. field:<id> 는 이미 있는 그 필드
    const chosen = ans.extra?.[e.h];
    const def = chosen?.startsWith("field:") ? defs.find((d) => d.id === chosen.slice(6)) : !chosen || chosen === "field" ? defBy.get(lc(e.h)) : undefined;
    if (def) return { ...e, def, to: "field" as const };
    const pick = chosen ?? opts.extra?.[e.h] ?? opts.extraDefault ?? "skip";
    if (!chosen && file.stibee?.memo.has(e.i)) return { ...e, to: "memo_append" as const };
    return { ...e, to: pick === "field" && e.h.length <= 40 ? "new_field" as const : pick === "skip" ? "skip" as const : "memo_append" as const };
  });
  const noConsent = new Map<number, string>(), unread = new Map<number, string>(), noDateRows = new Set<number>(), offRows = new Set<number>(), person = new Map<number, string>();
  const rowConsents = new Map<number, ResultLine["c"]>(), droppedRows = new Set<number>();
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
    const fileOff = !!file.stibee && !("send_mail" in file.cols) && mailPick === "off";
    if (fileOff && file.stibee!.at !== null) p.v.send_mail_off_at = (cells[file.stibee!.at] ?? "").trim();
    const fileOn = !!file.stibee && !("send_mail" in file.cols) && mailPick === "on"; // 창에서 구독 중을 고른 파일은 받음이다
    const sm = fileOff ? "off" : fileOn ? "on" : readSendMail(p.v.send_mail ?? "");
    const offAt = (p.v.send_mail_off_at ?? "").trim();
    // 안 받음이면 끈다. 받음은 날짜보다 앞선다(다시 구독한 사람). 상태가 없거나 모르는 값이면 메일 끈 시각 칸으로 정한다
    if (sm === "off" || (sm !== "on" && hasOffAt(offAt))) {
      const iso = offAt ? parseLocalTime(offAt, tz) : null;
      x.mail_off = { at: iso && Date.parse(iso) <= Date.now() ? iso : null }; // 못 읽는 시각과 미래 시각은 반영 시각으로 둔다. 거부는 빼지 않는다
    }
    // 모르는 값은 고객을 가져오고 발송 메일 받기를 그대로 둔다(번호 14). 메일 끈 시각으로 끈 줄에는 이 이유가 없다
    const smWhy = sm === "bad" && !x.mail_off ? t(L, "import.skip.sendMail", { value: (p.v.send_mail ?? "").slice(0, 20) }) : null;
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
    const site = { id: consentSite, missing: null as string | null }; // 동의를 넣을 사이트: 처음 적힌 곳, 없으면 고른 곳
    if (sv) { // 내보내기가 쉼표로 이은 여러 사이트도 받는다. 통째로 먼저 찾고, 못 찾으면 쉼표로 쪼갠다
      const whole = sf.find(sv);
      const parts = whole ? [sv] : sv.split(",").map((z) => z.trim()).filter(Boolean);
      site.id = whole ?? sf.find(parts[0] ?? ""); site.missing = site.id ? null : parts[0] ?? sv;
      for (const part of parts) { const id = whole ?? sf.find(part); if (id) x.sites.push(id); else siteMissing.push({ row: p.row, value: part.slice(0, 80) }); }
    }
    else if (fileSite) x.sites.push(fileSite);
    const cs = cr.read(p, site);
    x.consents.push(...cs.consents);
    if (cs.mail_off) x.mail_off ??= cs.mail_off;
    if (memo.length > LEN.memo) { skips.push(skipOf(file, p, t(L, "import.skip.tooLong", { field: colLabel("contacts", "memo", L) }))); continue; }
    if (!name && !hasWho(w)) { skips.push(skipOf(file, p, t(L, "import.skip.allEmpty"))); continue; }
    if (!hasWho(w)) { skips.push(skipOf(file, p, t(L, "import.skip.noKey"))); continue; } // 이름만으로는 같은 고객인지 알 수 없다
    if (cs.reasons.length) noConsent.set(p.row, cs.reasons.join(" / "));
    else if (legacy && cs.dropped) noConsent.set(p.row, t(L, cr.dropped === "term_off" ? "import.noConsent.termOff" : "import.noConsent.noPermission"));
    if (smWhy) unread.set(p.row, smWhy);
    if (cs.no_date) noDateRows.add(p.row);
    if (cs.dropped) droppedRows.add(p.row);
    rowConsents.set(p.row, cs.consents.map((c) => [c.item_id ?? c.item_ref!, c.kind, c.at]));
    if (x.mail_off) offRows.add(p.row);
    ok.push({ p, w, memo, x });
  }
  const idx = await loadIndex(ws, { emails: ok.flatMap((x) => x.w.emails), phones: ok.flatMap((x) => x.w.phones), ext: ok.flatMap((x) => x.w.ext ? [x.w.ext] : []) });
  const known = await existingOf(ws, [...idx.recs.keys()]);
  const order = new Set<Rec>(); // 파일에서 처음 나온 순서
  for (const { p, w, memo: memo0, x } of ok) {
    const name = p.v.name || null, memo = memo0 || null;
    const r = idx.match(w, name, L);
    if (isBad(r)) { skips.push(skipOf(file, p, r.bad)); continue; }
    if (!r) { const c = createContact(idx, w, name, memo); order.add(c); person.set(p.row, c.id); addExtras(c, x, undefined); continue; }
    const m = mergeInto(idx, r, w, name, memo, L);
    if (isBad(m)) { skips.push(skipOf(file, p, m.bad)); continue; }
    addExtras(r, x, r.op ? undefined : known.get(r.id));
    order.add(r);
    person.set(p.row, r.id);
  }
  let ops: Op[] = [...order].map((r) => r.op ?? (r.upd ? { ...r.upd, fill: true } : { t: "c_same", id: r.id }));
  const { past, existing } = await cr.markPast(ops, (id) => !!known.get(id)?.mailOff);
  if (ans.consented_only) { // 동의한 고객만. 계획과 숫자가 모두 남은 고객의 것이 된다
    const kept = new Set<string>();
    ops = ops.filter((o) => isConsented(o) && !!kept.add(o.t === "c_new" ? o.ref : (o as { id: string }).id));
    for (const [row, who] of person) if (!kept.has(who)) { person.delete(row); noConsent.delete(row); unread.delete(row); noDateRows.delete(row); offRows.delete(row); }
  }
  // 고객까지 건너뛴 줄은 동의를 뺀 줄로 다시 세지 않는다
  for (const k of skips) { noConsent.delete(k.row); unread.delete(k.row); noDateRows.delete(k.row); }
  opts.probe?.({ defs, file, xcols, person, existing, noDate: noDateRows, noConsent: new Set(noConsent.keys()), mailOff: offRows, itemInfo: cr.itemInfo });
  const optedOut = ops.filter((o) => past.has(o)).length; // 전에 거부한 고객만. 이번에 처음 끄는 고객은 mail_off 에만 센다
  const no_consent = [...noConsent].map(([row, reason]) => ({ row, reason })).sort((a, b) => a.row - b.row);
  const unreadList = [...unread].map(([row, reason]) => ({ row, reason })).sort((a, b) => a.row - b.row);
  // 지금 화면은 건너뛰는 줄 목록만 보인다. 한 줄에 하나로 합쳐 넣는다
  if (legacy) for (const row of new Set([...noConsent.keys(), ...unread.keys()])) {
    const c = noConsent.get(row), u = unread.get(row);
    const reason = [c && t(L, "import.noConsent.kept", { reason: c }), u && t(L, "import.unread.kept", { reason: u })].filter(Boolean).join(" / ");
    skips.push({ row, reason, cells: file.cells.get(row) ?? [], imported: true });
  }
  skips.sort((a, b) => a.row - b.row);
  const skipWhy = new Map(skips.filter((k) => !k.imported).map((k) => [k.row, k.reason]));
  const lines: ResultLine[] = file.rows.map((p) => {
    const key = words(p.v.email ?? "")[0] ?? words(p.v.phone ?? "")[0] ?? "";
    const skip = skipWhy.get(p.row), who = person.get(p.row);
    if (skip || !who) return { row: p.row, key, why: [skip ?? t(L, "import.result.consentedOnly")], c: [] };
    // 동의를 뺀 이유. 줄마다의 이유가 없는 것은 통째로 뺀 것과, 날짜가 비어 빼기를 고른 것이다
    const why = noConsent.get(p.row) ?? (droppedRows.has(p.row) ? t(L, cr.dropped === "term_off" ? "import.noConsent.termOff" : "import.noConsent.noPermission")
      : noDateRows.has(p.row) && ans.no_date === "drop" ? t(L, "import.noConsent.noDate") : "");
    return { row: p.row, key, who, why: [why, unread.get(p.row)].filter((v): v is string => !!v), c: rowConsents.get(p.row) ?? [] };
  });
  const setup = cr.setup(ops);
  const items_new = [...new Set((setup?.items ?? []).map((i) => i.name))];
  const nNew = ops.filter((o) => o.t === "c_new").length;
  const have = new Set(tagList.map((y) => lc(y.name)));
  const newTagNames = new Map<string, string>(); // 소문자 키 -> 처음 나온 표기
  for (const n of ops.flatMap((o) => ("tags" in o ? o.tags ?? [] : []))) if (!have.has(lc(n)) && !newTagNames.has(lc(n))) newTagNames.set(lc(n), n.trim());
  const newTags = newTagNames;
  const colOf = new Map(Object.entries(file.cols).map(([k, i]) => [i, k]));
  const cols = file.header.map((h, i) => {
    const xc = xcols.find((c) => c.i === i);
    const hd = h.replace(/^﻿/, "").trim();
    if (!xc && isConsentCol(i)) return { header: hd, to: cr.dropped ? "skip" as const : "consent" as const };
    return xc ? { header: hd, to: xc.to, ...(xc.def ? { field: xc.def.name } : {}) } : { header: hd, to: (colOf.get(i) as ContactColTo | undefined) ?? "skip" };
  }).filter((c) => c.header);
  const nMailOff = ops.reduce((n, o) => n + ("mail_off" in o && o.mail_off ? 1 : 0), 0);
  const nConsents = ops.reduce((n, o) => n + ("consents" in o ? o.consents?.length ?? 0 : 0), 0);
  const contact: ContactPreview = { cols, ...(nConsents ? { consents: nConsents } : {}), ...(items_new.length ? { items_new } : {}), ...(optedOut ? { opted_out: optedOut } : {}), ...("send_mail" in file.cols || nMailOff || (file.stibee && mailPick === "off") ? { mail_off: nMailOff } : {}), ...(file.stibee ? { stibee: { mail: mailPick, ask: !("send_mail" in file.cols), consent: nConsents, no_date: noDateRows.size, blocked, ad: [file.stibee.ad, file.stibee.adAt, file.stibee.adOff].flatMap((i) => i === null ? [] : [file.header[i].replace(/^\uFEFF/, "").trim()]) } } : {}), new_tags: newTags.size, new_tag_names: [...newTagNames.values()].slice(0, 20), unmatched_cols: xcols.filter((c) => !c.def).map((c) => c.h), site_missing: siteMissing.slice(0, 50), site_missing_total: siteMissing.length, site: fileSite };
  const summary: Summary = { kind: "contacts", rows: file.rows.length, new: nNew, updated: ops.filter((o) => o.t === "c_upd").length, skipped: skips.length, locked: await lockedOf(ws, nNew), conversations: 0, messages: 0, contacts_created: nNew, contact };
  const chunks = batches(ops, CHUNK.contacts);
  if (setup) { if (chunks[0]) chunks[0].unshift(setup); else chunks.push([setup]); }
  const consent: ConsentPlan = { no_consent, items_new, texts_new: setup?.texts.length ?? 0, dropped: cr.dropped, ad_unknown: cr.adUnknown, no_date: noDateRows.size, opted_out: optedOut,
    saved: ops.flatMap((o) => ("consents" in o ? o.consents ?? [] : [])).filter((c) => c.kind === "granted" && !existing.has(c)).length, existing: existing.size };
  return { v: 1, kind: "contacts", lines, locale: L, consent, unread: unreadList, file_name: fileName, header: file.header, skips, chunks, summary };
}

// 동의한 고객만 가져오기(consented_only)에 남는 고객. 이미 있는 고객의 거부는 버리면 광고가 계속 나가서 함께 남긴다(기존 고객은 한도에 세지 않는다)
export function isConsented(o: Op): boolean {
  if (o.t !== "c_new" && o.t !== "c_upd") return false;
  return !!o.consents?.some((c) => c.kind === "granted") || (o.t === "c_upd" && (!!o.mail_off || !!o.consents?.length));
}

// 고객별 잠금은 없어졌다(fd7e3f5c): 1,000명을 넘으면 워크스페이스가 잠길 뿐 새 고객은 그대로 들어간다. 미리보기와 결과의 locked 는 항상 0 이다
async function lockedOf(_ws: string, _nNew: number): Promise<number> {
  return 0;
}

// 고객 한도. cmd_import_begin 과 같은 조건으로 센다
export async function contactLimit(ws: string, nNew: number): Promise<ContactLimit> {
  await loadPlanTable();
  const [row, cur] = await Promise.all([
    db().from("workspaces").select("plan,plan_override,workspace_app_packs(pack)").eq("id", ws).limit(1).then((r) => (must(r) as PlanRef[])[0]),
    db().from("contacts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).is("merged_into", null).is("deleted_at", null).eq("draft", false),
  ]);
  if (cur.error) throw cur.error;
  const max = row ? planLimit(row, "contact_limit") : null, after = (cur.count ?? 0) + nNew;
  return { over: max !== null && after > max, after, max };
}

// ---- 대화를 붙일 사이트 ----
export type ConvSite = { id: string; name: string; domain: string };
// 멤버가 문의를 볼 수 있는 사이트(만든 순서)와 처음 값. 처음 값은 cmd_import_chunk 의 기본 규칙(앱에 표시하는 사이트 우선, 그다음 먼저 만든 사이트)이다.
// MCP 토큰에는 문의 읽기 키가 없을 수 있어 토큰이 아니라 계정의 권한으로 거른다(콘솔과 같은 목록)
export async function convSites(ws: string, account: string, isOwner: boolean): Promise<{ sites: ConvSite[]; site: string | null }> {
  const [rows, ids] = await Promise.all([
    db().from("widgets").select("id,key,name,display_name,favicon_origin,allowed_origins,show_in_app,page_slug").eq("workspace_id", ws).order("created_at").order("id")
      .then((r) => must(r) as { id: string; key: string; name: string | null; display_name: string | null; favicon_origin: string | null; allowed_origins: string[] | null; show_in_app: boolean | null; page_slug: string | null }[]),
    isOwner ? null : rpc<unknown[]>("account_site_ids", { p_account: account, p_ws: ws, p_keys: ["conversation.read.all", "conversation.read.assigned"] })
      .then((r) => new Set(r.map((x) => (typeof x === "string" ? x : String((x as { account_site_ids: string }).account_site_ids))))),
  ]);
  const seen = ids ? rows.filter((w) => ids.has(w.id)) : rows;
  const first = seen.find((w) => w.show_in_app && w.page_slug) ?? seen[0];
  return { sites: seen.map((w) => ({ id: w.id, name: w.display_name || w.name || w.key, domain: hostOf(w.favicon_origin ?? w.allowed_origins?.[0] ?? "") })), site: first?.id ?? null };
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

async function planConversations(ws: string, file: ParsedFile, L: Locale, fileName: string, tz: string, site: string | null): Promise<Plan> {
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
    const status = ls.map((l) => l.status).find(Boolean) ?? "closed";
    const conv: Op = { t: "conv", contact: r.id, status, msgs, ...(site ? { widget_id: site } : {}) };
    const u = unitOf.get(r.id) ?? (units.push([]), units[units.length - 1]);
    unitOf.set(r.id, u); u.push(conv);
    nConv++; nMsg += msgs.length;
  }
  // 첫 대화 미리 보기(열이 제대로 읽혔는지 확인용), 잠기는 새 고객의 대화 수
  const fmtAt = previewAt(L, tz);
  const [fk, fls] = [...groups.entries()][0] ?? [];
  let first: FirstConv | undefined;
  if (fk !== undefined) {
    const fr = idx.find(whoOfGroup.get(fk)!);
    const sorted = [...fls].sort((a, b) => a.at.localeCompare(b.at));
    const name = fr?.name || [...(fr?.email ?? [])][0] || [...(fr?.phone ?? [])][0] || fr?.external_id || "";
    first = {
      conv: fk, name,
      status: t(L, `import.status.${fls.map((l) => l.status).find(Boolean) ?? "closed"}`),
      msgs: sorted.slice(0, 5).map((l) => ({ note: l.s === "note", who: l.s === "contact" ? name || t(L, "import.sender.contact") : l.s === "note" ? t(L, "import.sender.note") : l.p.v.operator || t(L, "import.sender.operator"), at: fmtAt(l.at), body: l.body.replace(/\s+/g, " ").slice(0, 200) })),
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
  // 이미 있는 대화는 반영에서 빠지므로 가져오는 수에서도 뺀다
  const found = await Promise.all(chunks.map((c) => rpc<{ conversations: number; messages: number }>("cmd_import_conv_found", { p_ws: ws, p_ops: c })));
  const had = found.reduce((n, x) => n + x.conversations, 0), hadMsg = found.reduce((n, x) => n + x.messages, 0);
  const summary: Summary = { kind: "conversations", rows: file.rows.length, new: nConv - had, updated: 0, skipped: skips.length, locked: lockedN, locked_conversations: lockedConvs, first, conversations: nConv - had, conversations_existing: had, messages: nMsg - hadMsg, contacts_created: created, limit: await contactLimit(ws, created) };
  return { v: 1, kind: "conversations", file_name: fileName, header: file.header, skips, chunks, summary };
}

// 파일 -> 계획. 오류는 머리글이나 크기 같은 파일 전체 문제(사람이 파일을 고쳐 다시 올린다)
export async function buildPlan(ws: string, kind: TableKind, text: string, L: Locale, fileName = "", tz = "Asia/Seoul", opts: PlanOpts = {}): Promise<Plan | PlanFail> {
  const file = readImport(kind, text, opts.answers?.columns);
  if (isParseError(file)) {
    return { error: file.error, message: t(L, `import.err.${file.error}`, { columns: file.columns ?? "", limit: String(file.limit ?? "") }) };
  }
  return kind === "contacts" ? planContacts(ws, file, L, fileName, tz, opts) : planConversations(ws, file, L, fileName, tz, opts.site ?? null);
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

// 같은 응답인지 가리는 열쇠(요구 f6ef7bb1 번호 18): 제출 시각과 답(연락처 답은 정규화한 값). 제출 시각이 비었던 응답은 답만 본다
function respKey(qs: QuestionRow[], answers: Record<string, unknown>, at: string | null): string {
  const kind = new Map(qs.map((q) => [q.key, q.kind]));
  const norm = (k: string, v: unknown) => Array.isArray(v) ? [...v].sort()
    : typeof v !== "string" ? v : kind.get(k) === "email" ? normEmail(v) ?? v : kind.get(k) === "phone" ? normPhone(v) ?? v : v;
  return JSON.stringify([at === null ? null : Date.parse(at), Object.keys(answers).sort().map((k) => [k, norm(k, answers[k])])]);
}

// 이 설문에 이미 가져온 응답을 열쇠마다 센다. 파일의 같은 줄은 이 수만큼만 이미 있는 것이다
// ponytail: 미리 보기 때 센다. 같은 파일의 계획 둘을 미리 만들어 차례로 반영하면 겹친다. 막으려면 cmd_import_chunk 에서 다시 센다
async function importedCounts(ws: string, formId: string, qs: QuestionRow[]): Promise<Map<string, number>> {
  const rows = await readAll<{ answers: Record<string, unknown>; submitted_at: string; import_no_time: boolean }>(
    () => db().from("form_responses").select("answers,submitted_at,import_no_time").eq("workspace_id", ws).eq("form_id", formId).eq("draft", false).not("import_id", "is", null), ["created_at", "id"]);
  const m = new Map<string, number>();
  for (const r of rows) { const k = respKey(qs, r.answers, r.import_no_time ? null : r.submitted_at); m.set(k, (m.get(k) ?? 0) + 1); }
  return m;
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

  const skips: Skip[] = [], ok: { c: string[]; answers: Record<string, string | string[]>; at: string; noTime: boolean; w: Who; name: string | null }[] = [];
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
    ok.push({ c, answers: r.answers, at, noTime: !rawAt, name, w: { emails: [...new Set(emails)], phones: [...new Set(phones)], ext: null } });
  }
  // 고객: 이메일이나 휴대폰 답으로 기존 고객을 찾고 없으면 새로 만든다. 기존 고객의 이름은 바꾸지 않고 새 연락처만 더한다. 답에 연락처가 없으면 고객 없이 응답만 둔다
  const have = await importedCounts(ws, formId, qs);
  const fresh = ok.filter((x) => {
    const k = respKey(qs, x.answers, x.noTime ? null : x.at), n = have.get(k) ?? 0;
    if (n) have.set(k, n - 1);
    return !n;
  });
  const idx = await loadIndex(ws, { emails: fresh.flatMap((x) => x.w.emails), phones: fresh.flatMap((x) => x.w.phones), ext: [] });
  const units = new Map<Rec | null, { r: Rec | null; ops: Op[] }>(); // 새 고객 작업과 그 고객의 응답은 같은 조각에 둔다
  const lone: Op[][] = [];
  for (const x of fresh) {
    let r: Rec | null = null;
    if (hasWho(x.w)) {
      r = idx.find(x.w);
      if (!r) r = createContact(idx, x.w, x.name, null);
      else mergeInto(idx, r, x.w, null, null, L);
    }
    const op: Op = { t: "resp", contact: r?.id ?? null, answers: x.answers, submitted_at: x.at, ...(x.noTime ? { no_time: true as const } : {}) };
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
  const f0 = fresh[0] ?? ok[0];
  const atLabel = f0 && new Intl.DateTimeFormat("ko-KR", { timeZone: tz, month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(f0.at));
  const first_resp = f0 && { at: atLabel!, name: f0.name, answers: mappedQs.filter((q) => q.kind !== "name" && f0.answers[q.key] !== undefined).map((q) => ({ label: qName(q), value: [f0.answers[q.key]].flat().join(", ").slice(0, 200) })) };
  const colQ = new Map([...cols].map(([k, i]) => [i, qs.find((q) => q.key === k)!]));
  const first_row: FirstRowCol[] | undefined = f0 && all[hi].flatMap((h, i): FirstRowCol[] => {
    const header = h.replace(/^\uFEFF/, "").trim(), value = (f0.c[i] ?? "").trim().slice(0, 200), q = colQ.get(i);
    if (!header) return [];
    if (i === timeCol) return [{ header, value: value && previewAt(L, tz)(f0.at), to: "submitted", to_label: t(L, "import.form.toSubmitted") }];
    return [q ? { header, value, to: "question", to_label: qName(q) } : { header, value, to: "skip", to_label: t(L, "import.ask.to.skip") }];
  });
  const limit = await contactLimit(ws, created);
  const summary: Summary = { limit, form_cols: { mapped: mappedQs.map(qName), unmapped, time: timeCol >= 0 }, first_resp, first_row, kind: "form_responses", rows: body.length, new: fresh.length, updated: 0, skipped: skips.length, locked: await lockedOf(ws, created), conversations: 0, messages: 0, contacts_created: created, contacts_existing: [...units.keys()].filter((r) => r && !r.op).length, existing_responses: ok.length - fresh.length, responses: fresh.length };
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
  return toCsv([[...plan.header, t(L, "import.skipReasonCol")], ...plan.skips.map((s) => [...plan.header.map((_, i) => s.cells[i] ?? ""), s.reason])]);
}

// import.previewed: 개인정보 없이 수만 남긴다(미리보기는 상태를 바꾸지 않아 이벤트만 쓴다)
// 고객 가져오기는 import.applied 와 같은 이름의 네 수를 더한다. 답하지 않은 질문에 달린 수는 null 이다.
// view 는 질문을 거친 계획(askImport)의 것이다. 없으면(질문 없는 preview) 계획의 값이 곧 반영할 값이다
export async function emitPreviewed(ws: string, actor: { type: string; id: string }, via: "console" | "mcp", { summary: s, consent: c }: Plan, view?: PlanView) {
  const n = view?.numbers, wait = n?.consents_saved === null;
  const termsWait = view?.questions.some((q) => q.id === "terms" && q.required && q.answer === null);
  const counts = c && {
    consents_saved: n ? n.consents_saved : c.saved, consents_existing: n ? n.consents_existing : c.existing,
    items_created: wait ? null : c.items_new.length, texts_created: wait || termsWait ? null : c.texts_new,
  };
  await rpc("emit_event", { p_ws: ws, p_type: "import.previewed", p_agg_type: "workspace", p_agg_id: ws, p_actor: actor,
    p_payload: { kind: s.kind, via, rows: s.rows, new: s.new, updated: s.updated, skipped: s.skipped, locked: s.locked, ...counts, visibility: "internal" } });
}

// ---- 반영 ----
export type ApplyStep = { import_id: string; n: number; total: number; done: boolean; counts?: Record<string, number> };

// 조각 n(0부터)을 반영한다. 0번이면 가져오기를 시작하고(import_id 발급), 마지막 조각이면 끝낸다(import.applied)
// token: 계획 토큰. 0번을 다시 보내면 새로 시작하지 않고 그 가져오기를 이어 간다. begun: 시작(한도 검사)이 통과한 뒤, 0번 조각 전에 한다
export async function applyChunk(a: { ws: string; account: string; via: "console" | "mcp"; plan: StoredPlan; importId: string | null; n: number; token?: string; begun?: () => Promise<unknown> }): Promise<ApplyStep> {
  const blocked = a.plan.summary.contact?.stibee?.blocked;
  if (blocked) throw new Error("import_blocked:site_missing");
  const total = Math.max(a.plan.chunks.length, 1);
  let id = a.importId;
  if (a.n === 0 && !id && a.token) id = (await importOf(a.ws, a.token))?.id ?? null;
  if (a.n === 0 && !id) id = await rpc<string>("cmd_import_begin", {
    p_account: a.account, p_ws: a.ws, p_kind: a.plan.kind, p_file: a.plan.file_name, p_via: a.via, p_form: a.plan.form_id ?? null,
    p_token: a.token ?? null, p_expires: a.plan.expires_at ?? null, p_sha256: a.plan.sha256 ?? null, p_rows: a.plan.summary.rows, p_new: a.plan.summary.contacts_created,
    // 계획을 만든 시각. 그 뒤에 같은 파일이 가져와졌으면 DB 가 import_same_file 로 거절한다. 콘솔 계획은 만료 시각에서 되짚는다
    p_planned: a.plan.planned_at ?? (a.plan.expires_at ? new Date(Date.parse(a.plan.expires_at) - PLAN_TTL_MS).toISOString() : null),
  });
  if (!id) throw new Error("import_not_found");
  if (a.n === 0) await a.begun?.();
  await rpc("cmd_import_chunk", { p_account: a.account, p_import: id, p_chunk: a.n, p_ops: a.plan.chunks[a.n] ?? [] });
  const done = a.n >= total - 1;
  let counts: Record<string, number> | undefined;
  if (done) {
    try { counts = await rpc<Record<string, number>>("cmd_import_finish", { p_account: a.account, p_import: id, p_skipped: a.plan.skips.filter((x) => !x.imported).length }); }
    catch (e) { // 마지막 조각을 다시 보낸 경우: 이미 끝난 가져오기의 결과를 돌려준다
      if ((e as Error).message !== "import_not_running") throw e;
      counts = (await belongsTo(a.ws, id))?.counts;
    }
    // 결과 파일을 못 만들어도 끝난 가져오기를 실패로 알리지 않는다
    if (a.plan.lines) await writeResult(a.ws, id, a.plan).catch((e) => console.error("import result failed", { import: id, msg: (e as Error).message }));
  }
  return { import_id: id, n: a.n, total, done, counts };
}

// 한 번에 끝까지(MCP). 사람 화면은 조각마다 요청한다
export async function applyAll(ws: string, account: string, via: "console" | "mcp", plan: StoredPlan, begun?: () => Promise<unknown>): Promise<Record<string, number>> {
  let id: string | null = null, last: ApplyStep | null = null;
  for (let n = 0; n < Math.max(plan.chunks.length, 1); n++) { last = await applyChunk({ ws, account, via, plan, importId: id, n, begun }); id = last.import_id; }
  return { ...(last!.counts ?? {}), import_id: id } as unknown as Record<string, number>;
}

export async function belongsTo(ws: string, importId: string) {
  return must(await db().from("imports").select("id,kind,form_id,status,counts,created_at,applied_at,plan_token").eq("id", importId).eq("workspace_id", ws).maybeSingle()) as
    { id: string; kind: ImportKind | "form" | "sends"; form_id: string | null; status: string; counts: Record<string, number>; created_at: string; applied_at: string | null; plan_token: string | null } | null;
}

export async function undoImport(ws: string, account: string, importId: string) {
  return rpc<Record<string, number>>("cmd_import_undo", { p_account: account, p_import: importId });
}
export type UndoPreview = { remove_contacts: number; keep_contacts: number; revert_contacts: number; void_consents: number; remove_conversations: number; keep_conversations: number };
export async function undoPreview(account: string, importId: string) {
  return rpc<UndoPreview>("cmd_import_undo_preview", { p_account: account, p_import: importId });
}

// 문의 설정의 지난 대화 가져오기 줄: 되돌릴 수 있는 것(24시간 안) 전부와 그보다 앞선 가장 최근 하나. 하다가 멈춘 것도 되돌릴 수 있다
export type RecentConversationImport = { id: string; status: "applied" | "running"; at: string; conversations: number; undo_until: string | null };
export async function recentConversationImports(ws: string): Promise<RecentConversationImport[]> {
  const rows = must(await db().from("imports").select("id,status,counts,applied_at,created_at").eq("workspace_id", ws).eq("kind", "conversations").neq("status", "undone").order("created_at", { ascending: false }).limit(100)) as
    { id: string; status: "applied" | "running"; counts: Record<string, number>; applied_at: string | null; created_at: string }[];
  const all = rows.filter((r) => r.counts.conversations).map((r) => {
    const at = r.applied_at ?? r.created_at, until = Date.parse(at) + IMPORT_UNDO_MS;
    return { id: r.id, status: r.status, at, conversations: r.counts.conversations, undo_until: until > Date.now() ? new Date(until).toISOString() : null };
  });
  const past = all.find((r) => !r.undo_until);
  return [...all.filter((r) => r.undo_until), ...(past ? [past] : [])];
}

// ---- 지난 발송(계약 docs/import.md 5절). 콘솔과 MCP 가 같이 쓴다 ----

// 파일을 읽고 이미 가져온 발송과 맞춘 계획. 읽지 못하면 {error, message}
export async function planSends(ws: string, text: string, L: Locale, fileName = "") {
  const existing = await readAll<{ subject: string; sent_at: string }>(() => db().from("sends").select("subject,sent_at").eq("workspace_id", ws).not("import_id", "is", null).is("deleted_at", null), ["id"]);
  return planSendImport(text, { L, existing, fileName });
}

// 화면과 MCP 가 받는 모양. skips 는 앞의 cap 줄만 담는다(전부는 ?skips 파일)
export function sendView(p: SendPlan, cap: number) {
  return {
    count: p.count, existing: p.existing, from: p.from, to: p.to, period: p.period, avg_open_rate: p.avg_open_rate,
    preview: p.preview.map(({ row, subject, date, recipients, open_rate, click_rate }) => ({ row, subject, date, recipients, open_rate, click_rate })),
    skipped: p.skips.length, skips: p.skips.slice(0, cap).map((s) => ({ row: s.row, reason: s.reason })),
  };
}

export async function emitSendsPreviewed(ws: string, actor: { type: string; id: string }, via: "console" | "mcp", p: SendPlan) {
  await rpc("emit_event", { p_ws: ws, p_type: "import.previewed", p_agg_type: "workspace", p_agg_id: ws, p_actor: actor,
    p_payload: { kind: "sends", via, rows: p.rows.length + p.skips.length, sends_created: p.count, sends_existing: p.existing, skipped: p.skips.length, visibility: "internal" } });
}

// 요청 하나로 끝난다. rows 는 읽은 줄 전부다(이미 있는 줄은 DB 가 뺀다). 새로 넣을 것이 없으면 import_id 는 null
export function applySends(ws: string, account: string, via: "console" | "mcp", p: Pick<StoredSend, "file_name" | "rows" | "skips" | "sha256" | "file_rows">, token: string | null) {
  return rpc<{ import_id: string | null; sends_created: number; sends_existing: number; skipped: number }>("cmd_import_sends", {
    p_account: account, p_ws: ws, p_file: p.file_name, p_rows: p.rows, p_skipped: p.skips.length, p_via: via, p_token: token, p_sha256: p.sha256, p_file_rows: p.file_rows,
  });
}

// 지금 되돌릴 수 있는 발송 가져오기(24시간 안), 새것부터
export async function recentSends(ws: string) {
  const rows = must(await db().from("imports").select("id,counts,applied_at").eq("workspace_id", ws).eq("kind", "sends").eq("status", "applied")
    .gt("applied_at", new Date(Date.now() - IMPORT_UNDO_MS).toISOString()).order("applied_at", { ascending: false }).limit(100)) as { id: string; counts: { sends_created?: number }; applied_at: string }[];
  return rows.map((r) => ({ import_id: r.id, sends: r.counts.sends_created ?? 0, at: r.applied_at, undo_until: new Date(Date.parse(r.applied_at) + IMPORT_UNDO_MS).toISOString() }));
}
