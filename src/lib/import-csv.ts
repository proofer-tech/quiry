// 데이터 가져오기 CSV 읽기와 템플릿. 서버와 브라우저가 같이 쓰므로 server-only 를 붙이지 않는다.
// CSV 내용은 데이터로만 다룬다(수식을 실행하지 않는다). 내보내는 CSV 는 csvCell 이 엑셀 수식을 막는다.
import { t, type Locale } from "./i18n";

export type TableKind = "contacts" | "conversations"; // 열이 고정인 가져오기. 설문 응답(form_responses)은 설문 질문이 열이라 import.ts 가 따로 읽는다
export type ImportKind = TableKind | "form_responses";
export const IMPORT_LIMITS = { bytes: 10 * 1024 * 1024, contacts: 10_000, messages: 50_000, responses: 5_000, questions: 200 };

// 열 키. 머리글 문구는 사전의 import.col.<종류>.<키> (ko, en 모두 받는다)
export const IMPORT_COLS = {
  contacts: ["name", "email", "phone", "external_id", "memo"],
  conversations: ["conv", "email", "phone", "external_id", "sender", "operator", "at", "body", "status"],
} as const;
// 고객 가져오기가 읽는 열. IMPORT_COLS.contacts 는 내보내기 머리글도 정하므로 건드리지 않고, 가져오기는 사이트와 태그 열을 더해서 읽는다
// 과거 동의 이관(consent_*): 한 줄에 항목 하나. 항목, 상태, 원래 시각은 함께 있어야 하고 문구 버전은 비워도 된다
// 발송 메일 받기(send_mail)와 메일 끈 시각(send_mail_off_at): 스티비 같은 곳에서 수신거부한 사람을 옮길 때 쓴다. 가져오기는 끄기만 하고 끈 메일을 다시 켜지 않는다
export const CONTACT_IMPORT_COLS = [...IMPORT_COLS.contacts, "site", "tags", "send_mail", "send_mail_off_at", "consent_item", "consent_status", "consent_at", "consent_version"] as const;
const colsOf = (kind: TableKind): readonly string[] => (kind === "contacts" ? CONTACT_IMPORT_COLS : IMPORT_COLS[kind]);
export type ContactCol = (typeof CONTACT_IMPORT_COLS)[number];
export type ConvCol = (typeof IMPORT_COLS.conversations)[number];

// 한글과 영어 머리글 말고 받아 주는 영어 별칭(엑셀에서 흔히 쓰는 이름)
const ALIASES: Record<string, string[]> = {
  "contacts.email": ["e-mail", "mail"], "contacts.phone": ["mobile", "phone number", "tel"], "contacts.external_id": ["externalid", "external id", "id", "member id", "user id", "회원 id", "회원id", "외부 id"],
  "contacts.memo": ["note", "notes"], "contacts.site": ["website"],
  "contacts.send_mail": ["수신거부", "수신 상태", "구독 상태", "구독상태", "unsubscribed", "subscribed", "subscription", "subscription status", "send mail", "email status", "mail status"],
  "contacts.send_mail_off_at": ["수신거부일", "수신거부 시각", "수신거부 일시", "구독취소일", "unsubscribed at", "unsubscribe date", "unsubscribed date", "mail off at"], "contacts.tags": ["tag", "labels"], "contacts.consent_item": ["consent item", "consent"], "contacts.consent_status": ["consent status"], "contacts.consent_at": ["consent time", "consented at"], "contacts.consent_version": ["consent version", "terms version"], "conversations.email": ["customer email", "e-mail"], "conversations.phone": ["customer phone", "mobile"],
  "conversations.external_id": ["customer external id", "customer id"], "conversations.conv": ["conversation", "conversation id", "conversation no"],
  "conversations.operator": ["operator", "agent"], "conversations.at": ["time", "sent at", "timestamp", "date"], "conversations.body": ["message", "text", "content"],
};

export const colLabel = (kind: TableKind, col: string, locale: Locale) => t(locale, `import.col.${kind}.${col}`);
const norm = (s: string) => s.replace(/^﻿/, "").toLowerCase().replace(/[\s_\-()（）]/g, "");

// 머리글 문구 -> 열 키 표(한글, 영어, 별칭)
function headerMap(kind: TableKind): Map<string, string> {
  const m = new Map<string, string>();
  for (const col of colsOf(kind)) {
    for (const l of ["ko", "en"] as const) m.set(norm(colLabel(kind, col, l)), col);
    for (const a of ALIASES[`${kind}.${col}`] ?? []) m.set(norm(a), col);
  }
  return m;
}

// 스티비 구독자 파일: 머리글에 '광고성 정보 수신 동의'와 '광고성 정보 수신동의일'이 함께 있으면 스티비 내보내기로 본다.
// 이메일 주소는 이메일, 그룹은 태그로 맞추고 구독 해지 사유는 메모에 붙인다. 구독일, 추가 경로, 마지막 업데이트일(수신거부 시각으로 쓴다)과 광고 동의 두 열은 건너뛴다. 나머지 열은 사용자 정의 필드라 기본 처리를 따른다
const STIBEE_SKIP = new Set(["추가경로", "구독일", "마지막업데이트일", "광고성정보수신동의", "광고성정보수신동의일", "광고성정보수신거부일"]);
function stibeeOf(header: string[], cols: Record<string, number>): Stibee | undefined {
  const idx = (h: string) => header.findIndex((x) => norm(x) === h);
  if (idx("광고성정보수신동의") < 0 || idx("광고성정보수신동의일") < 0) return undefined;
  const em = idx("이메일주소"), gr = idx("그룹"), at = idx("마지막업데이트일"), why = idx("구독해지사유");
  if (em >= 0 && !("email" in cols)) cols.email = em;
  if (gr >= 0 && !("tags" in cols)) cols.tags = gr;
  const adOff = idx("광고성정보수신거부일"), sub = idx("구독일");
  return { at: at >= 0 ? at : null, memo: new Set(why >= 0 ? [why] : []), ad: idx("광고성정보수신동의"), adAt: idx("광고성정보수신동의일"), adOff: adOff >= 0 ? adOff : null, sub: sub >= 0 ? sub : null };
}

// 바이트 -> 글자. UTF-8(BOM 유무)을 먼저 보고, 깨지면 CP949(엑셀 한국어 기본 저장)로 읽는다
export function decodeCsv(buf: Uint8Array): string {
  let b = buf;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("euc-kr").decode(b); }
}

// RFC 4180: 따옴표 안의 쉼표와 줄바꿈, "" 이스케이프, CRLF 와 LF
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false, i = 0;
  const s = text.replace(/^﻿/, "");
  while (i < s.length) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i += 2; continue; } q = false; i++; continue; }
      cell += c; i++; continue;
    }
    if (c === '"' && cell === "") { q = true; i++; continue; }
    if (c === ",") { row.push(cell); cell = ""; i++; continue; }
    if (c === "\r" || c === "\n") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = ""; i++; continue;
    }
    cell += c; i++;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (s && "=+-@\t\r".includes(s[0])) s = "'" + s; // 엑셀 수식으로 읽히지 않게
  return ['"', ",", "\n", "\r"].some((ch) => s.includes(ch)) ? `"${s.replaceAll('"', '""')}"` : s;
};
export const toCsv = (rows: unknown[][]) => "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

// 템플릿: UTF-8 BOM, 워크스페이스 언어 머리글, "(예시)" 로 시작하는 예시 두 줄
// 고객 템플릿은 이 워크스페이스의 추가 필드 이름(순서대로)을 마지막 열로 더한다. 예시 줄의 그 칸은 비워 둔다
export function templateCsv(kind: TableKind, locale: Locale, fieldNames: string[] = []): string {
  const cols = colsOf(kind), extra = kind === "contacts" ? fieldNames : [];
  const head = [...cols.map((c) => colLabel(kind, c, locale)), ...extra];
  const ex = (n: 1 | 2) => [...cols.map((c) => t(locale, `import.sample${n}.${kind}.${c}`)), ...extra.map(() => "")];
  return toCsv([head, ex(1), ex(2)]);
}

export type ParsedRow = { row: number; v: Record<string, string> }; // row: 파일의 줄 번호(머리글이 1)
// extras: 이름을 아는 열 말고 머리글이 있는 열(고객 파일만). 추가 필드 이름과 맞추거나 새 필드, 메모, 건너뛰기를 고른다
export type Stibee = { at: number | null; memo: Set<number>; ad: number; adAt: number; adOff: number | null; sub: number | null };
export type ParsedFile = { header: string[]; cols: Record<string, number>; rows: ParsedRow[]; cells: Map<number, string[]>; extras: { h: string; i: number }[]; stibee?: Stibee };
export type ParseError = { error: "empty" | "missingColumn" | "tooManyRows" | "tooLarge"; columns?: string; limit?: number };

const isSample = (cells: string[]) => {
  const first = (cells.find((c) => c.trim()) ?? "").trim();
  return ["ko", "en"].some((l) => first.startsWith(t(l as Locale, "import.sample.prefix")));
};

// 파일 하나를 읽는다. 머리글은 한글과 영어 모두, 열 순서는 상관없다. 예시 줄과 빈 줄은 건너뛴다(건너뛴 줄 수에 넣지 않는다).
export function readImport(kind: TableKind, text: string): ParsedFile | ParseError {
  const all = parseCsv(text);
  const hi = all.findIndex((r) => r.some((c) => c.trim()));
  if (hi < 0) return { error: "empty" };
  const map = headerMap(kind);
  const cols: Record<string, number> = {};
  all[hi].forEach((h, i) => { const k = map.get(norm(h)); if (k && !(k in cols)) cols[k] = i; });
  const stibee = kind === "contacts" ? stibeeOf(all[hi], cols) : undefined;
  const need: string[] = kind === "contacts"
    ? (["name", "email", "phone", "external_id"].some((k) => k in cols) ? [] : ["name", "email", "phone", "external_id"])
    : [...["conv", "sender", "at", "body"].filter((k) => !(k in cols)), ...(["email", "phone", "external_id"].some((k) => k in cols) ? [] : ["email"])];
  if (need.length) return { error: "missingColumn", columns: need.map((k) => colLabel(kind, k, "en")).join(", ") };
  const rows: ParsedRow[] = [], cells = new Map<number, string[]>();
  for (let r = hi + 1; r < all.length; r++) {
    const c = all[r];
    if (!c.some((x) => x.trim()) || isSample(c)) continue;
    const v: Record<string, string> = {};
    for (const [k, i] of Object.entries(cols)) v[k] = (c[i] ?? "").trim();
    rows.push({ row: r - hi + 1, v });
    cells.set(r - hi + 1, c);
  }
  const limit = kind === "contacts" ? IMPORT_LIMITS.contacts : IMPORT_LIMITS.messages;
  if (rows.length > limit) return { error: "tooManyRows", limit };
  // 내보내기 파일의 끝 두 열(만든 시각, 마지막 방문)은 가져올 때 무시한다
  const ignored = new Set(["createdAt", "lastSeenAt"].flatMap((k) => (["ko", "en"] as const).map((l) => norm(t(l, `import.col.contacts.${k}`)))));
  const known = new Set(Object.values(cols)), seen = new Set<string>(), extras: { h: string; i: number }[] = [];
  if (kind === "contacts") all[hi].forEach((h, i) => {
    const name = h.replace(/^﻿/, "").trim(), key = name.toLowerCase();
    if (!name || known.has(i) || ignored.has(norm(name)) || STIBEE_SKIP.has(norm(name)) && stibee || seen.has(key)) return;
    seen.add(key); extras.push({ h: name, i });
  });
  return { header: all[hi], cols, rows, cells, extras, ...(stibee ? { stibee } : {}) };
}

export const isParseError = (x: ParsedFile | ParseError): x is ParseError => "error" in x;

// 발송 메일 받기 칸의 값. 받음(on), 안 받음(off), 빈 칸(null: 지금 값을 둔다), 못 읽음(bad)
const MAIL_ON = new Set(["받음", "구독중", "구독", "구독함", "발송", "subscribed", "subscribe", "receive", "receiving", "yes", "y", "true", "on", "1", "o"]);
const MAIL_OFF = new Set(["안받음", "받지않음", "수신거부", "수신거부함", "거부", "구독취소", "구독해지", "해지", "unsubscribed", "unsubscribe", "optout", "optedout", "notreceiving", "no", "n", "false", "off", "0", "x"]);
export function readSendMail(v: string): "on" | "off" | "bad" | null {
  const k = v.trim().toLowerCase().replace(/[\s_\-]/g, "");
  if (!k) return null;
  return MAIL_OFF.has(k) ? "off" : MAIL_ON.has(k) ? "on" : "bad";
}

// 시각 "YYYY-MM-DD HH:mm"(초와 T 구분도 받는다)를 워크스페이스 시간대로 읽어 UTC ISO 로 바꾼다
export function parseLocalTime(s: string, tz: string): string | null {
  const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, se] = [m[1], m[2], m[3], m[4] ?? "0", m[5] ?? "0", m[6] ?? "0"].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
  const want = Date.UTC(y, mo - 1, d, h, mi, se);
  if (new Date(want).getUTCDate() !== d) return null; // 2월 31일 같은 날짜
  let fmt: Intl.DateTimeFormat;
  try { fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }); } catch { return null; }
  const offsetAt = (utc: number) => {
    const p = Object.fromEntries(fmt.formatToParts(new Date(utc)).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utc;
  };
  let utc = want - offsetAt(want);
  utc = want - offsetAt(utc); // 서머타임 경계에서 한 번 더 맞춘다
  return new Date(utc).toISOString();
}

// ---- 설문 질문 템플릿 ----
// 콘솔 미리 보기와 MCP dry_run 이 같은 함수를 쓴다. 순수 함수라 DB 를 보지 않는다.
export const QCOLS = ["label", "kind", "key", "required", "options", "help", "hidden"] as const;
export type QCol = (typeof QCOLS)[number];
export type QKind = "name" | "email" | "phone" | "short_text" | "long_text" | "single_choice" | "multi_choice";
export const QKINDS: readonly QKind[] = ["name", "email", "phone", "short_text", "long_text", "single_choice", "multi_choice"];
export type PlanQuestion = { key: string; kind: QKind; label: string; required: boolean; hidden: boolean; options: string[]; help_text: string };
export type PlanWarning = { row: number; code: "unknownKind" | "noOptions" | "noLabel"; detail: string };
export type QuestionPlan = { questions: PlanQuestion[]; rows: number[]; lines: number; total: number; required: number; changed: number; warnings: PlanWarning[] };

const qLabel = (col: QCol, l: Locale) => t(l, `import.qcol.${col}`);
const qKindLabel = (k: QKind, l: Locale) => t(l, `import.qkind.${k}`);
const YES = new Set(["예", "네", "o", "y", "yes", "true", "1"]);
export const warningText = (w: PlanWarning, l: Locale) => t(l, `import.qwarn.${w.code}`, { value: w.detail });

// 키: 영문 소문자로 시작하고 소문자, 숫자, _ 만 40자까지(cmd_form_save 규칙). 못 만들면 q<번호>
function slugKey(src: string, n: number): string {
  const s = src.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  return /^[a-z]/.test(s) ? s.slice(0, 36) : `q${n}`;
}

export function readQuestionPlan(text: string): QuestionPlan | ParseError {
  const all = parseCsv(text.normalize("NFC")); // macOS 는 한글을 NFD 로 저장하기도 한다
  const hi = all.findIndex((r) => r.some((c) => c.trim()));
  if (hi < 0) return { error: "empty" };
  const hmap = new Map<string, QCol>();
  for (const c of QCOLS) for (const l of ["ko", "en"] as const) hmap.set(norm(qLabel(c, l)), c);
  const cols: Partial<Record<QCol, number>> = {};
  all[hi].forEach((h, i) => { const k = hmap.get(norm(h)); if (k && !(k in cols)) cols[k] = i; });
  const need = (["label", "kind"] as const).filter((k) => !(k in cols));
  if (need.length) return { error: "missingColumn", columns: need.map((k) => qLabel(k, "en")).join(", ") };
  const kmap = new Map<string, QKind>();
  for (const k of QKINDS) { kmap.set(norm(k), k); for (const l of ["ko", "en"] as const) kmap.set(norm(qKindLabel(k, l)), k); }
  const get = (c: string[], k: QCol) => (cols[k] === undefined ? "" : (c[cols[k]!] ?? "")).trim();
  const questions: PlanQuestion[] = [], rows: number[] = [], warnings: PlanWarning[] = [], used = new Set<string>();
  let lines = 0;
  for (let r = hi + 1; r < all.length; r++) {
    const c = all[r], row = r - hi + 1;
    if (!c.some((x) => x.trim()) || isSample(c)) continue;
    lines++;
    const label = get(c, "label");
    if (!label) { warnings.push({ row, code: "noLabel", detail: "" }); continue; }
    if (questions.length >= IMPORT_LIMITS.questions) return { error: "tooManyRows", limit: IMPORT_LIMITS.questions };
    const rawKind = get(c, "kind");
    let kind = kmap.get(norm(rawKind));
    const options = [...new Set(get(c, "options").split("|").map((o) => o.trim()).filter(Boolean))];
    if (!kind) { kind = "short_text"; warnings.push({ row, code: "unknownKind", detail: rawKind }); }
    else if ((kind === "single_choice" || kind === "multi_choice") && !options.length) { warnings.push({ row, code: "noOptions", detail: rawKind }); kind = "short_text"; }
    const choice = kind === "single_choice" || kind === "multi_choice";
    const base = slugKey(get(c, "key") || label, questions.length + 1);
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
    used.add(key); rows.push(row);
    questions.push({ key, kind, label: label.slice(0, 200), required: YES.has(get(c, "required").toLowerCase()), hidden: YES.has(get(c, "hidden").toLowerCase()), options: choice ? options.slice(0, 50) : [], help_text: get(c, "help").slice(0, 300) });
  }
  return { questions, rows, lines, total: questions.length, required: questions.filter((q) => q.required).length, changed: warnings.filter((w) => w.code !== "noLabel").length, warnings };
}

// 템플릿: UTF-8 BOM, 워크스페이스 언어 머리글, "(예시)" 로 시작하는 예시 두 줄
export function questionTemplateCsv(locale: Locale): string {
  const ex = (n: 1 | 2) => QCOLS.map((c) => t(locale, `import.qsample${n}.${c}`));
  return toCsv([QCOLS.map((c) => qLabel(c, locale)), ex(1), ex(2)]);
}
