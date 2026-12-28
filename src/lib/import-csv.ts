// 데이터 가져오기 CSV 읽기와 템플릿. 서버와 브라우저가 같이 쓰므로 server-only 를 붙이지 않는다.
// CSV 내용은 데이터로만 다룬다(수식을 실행하지 않는다). 내보내는 CSV 는 csvCell 이 엑셀 수식을 막는다.
import { t, type Locale } from "./i18n";

export type TableKind = "contacts" | "conversations"; // 열이 고정인 가져오기. 설문 응답(form_responses)은 설문 질문이 열이라 import.ts 가 따로 읽는다
export type ImportKind = TableKind | "form_responses";
export const IMPORT_LIMITS = { bytes: 10 * 1024 * 1024, contacts: 10_000, messages: 50_000, responses: 5_000, sends: 5_000, questions: 200 };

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

// 값의 뜻이 뒤집히는 수신거부 열: Y 가 거부, N 이 받음이다(번호 14). 받음을 묻는 이름("구독 상태", "subscribed")과 갈라 둔다
const REFUSE_HEADERS = ["수신거부", "수신거부 여부", "메일 수신거부", "이메일 수신거부", "unsubscribed", "opted out", "opt out"];
// 한글과 영어 머리글 말고 받아 주는 별칭(엑셀에서 흔히 쓰는 이름)
const ALIASES: Record<string, string[]> = {
  "contacts.name": ["성명", "고객명", "회원명", "고객 이름", "회원 이름", "full name", "customer name"],
  "contacts.email": ["e-mail", "mail", "이메일 주소", "메일", "메일 주소", "전자우편", "email address"],
  "contacts.phone": ["mobile", "phone number", "tel", "연락처", "휴대폰 번호", "휴대전화", "휴대전화 번호", "핸드폰", "핸드폰 번호", "전화번호", "mobile number", "cell phone", "phone no"],
  "contacts.external_id": ["externalid", "external id", "id", "member id", "user id", "회원 id", "회원id", "외부 id", "member_no", "member number", "회원 번호", "고객 번호"],
  "contacts.memo": ["note", "notes", "비고"], "contacts.site": ["website"],
  "contacts.send_mail": [...REFUSE_HEADERS, "수신 상태", "구독 상태", "구독상태", "subscribed", "subscription", "subscription status", "send mail", "email status", "mail status"],
  "contacts.send_mail_off_at": ["수신거부일", "수신거부 시각", "수신거부 일시", "구독취소일", "unsubscribed at", "unsubscribe date", "unsubscribed date", "mail off at"], "contacts.tags": ["tag", "labels"], "contacts.consent_item": ["consent item", "consent"], "contacts.consent_status": ["consent status"], "contacts.consent_at": ["consent time", "consented at"], "contacts.consent_version": ["consent version", "terms version"], "conversations.email": ["customer email", "e-mail"], "conversations.phone": ["customer phone", "mobile"],
  "conversations.external_id": ["customer id", "회원 번호", "member number"], "conversations.conv": ["conversation", "conversation id", "conversation no"],
  "conversations.operator": ["operator", "agent"], "conversations.at": ["time", "sent at", "timestamp", "date"], "conversations.body": ["message", "text", "content"],
};

// 전에 쓰던 우리 머리글. 옛 템플릿과 내보내기 파일이 그대로 읽히게 지금 머리글과 같은 순위로 받는다
const OLD_HEADERS: Record<string, string[]> = { "contacts.external_id": ["외부 ID", "External ID"], "conversations.external_id": ["고객 외부 ID", "Customer external ID"] };

export const colLabel = (kind: TableKind, col: string, locale: Locale) => t(locale, `import.col.${kind}.${col}`);
export const normHeader = (s: string) => norm(s);
const norm = (s: string) => s.replace(/^﻿/, "").normalize("NFC").toLowerCase().replace(/[\s_\-()（）]/g, "");

// ---- 고객 파일의 열 자리 ----
// ColRole: 열이 어디로 가는지. ContactCol 말고는 한 줄에 고객 한 명과 동의 여러 개가 열로 있는 파일의 자리다(계약 docs/import.md 2절)
export const COL_ROLES = [...CONTACT_IMPORT_COLS, "joined_at", "ad", "ad_at", "ad_off_at", "terms", "terms_at", "consent_at_for", "consent_ip", "consent_path", "reason", "extra"] as const;
export type ColRole = (typeof COL_ROLES)[number];
export type Channel = "mail" | "sms" | "both";
// channel: ad 계열 열 이름에서 알아낸 채널(모르면 null). item: consent_at_for 의 항목 이름
export type ColInfo = { i: number; header: string; example: string; role: ColRole; channel?: Channel | null; item?: string };

const ROLE_NAMES: [ColRole, string[]][] = [
  ["joined_at", ["가입일", "가입일시", "가입일자", "가입 날짜", "가입 시각", "회원가입일", "등록일", "joined", "joined at", "join date", "date joined", "signup date", "sign up date", "signed up at", "registered at", "registration date"]],
  ["terms", ["이용약관", "이용약관 동의", "이용약관 동의 여부", "약관 동의", "서비스 이용약관 동의", "terms", "terms of service", "terms agreed", "terms accepted", "tos"]],
  ["terms_at", ["이용약관 동의일", "이용약관 동의일시", "이용약관 동의한 날", "이용약관에 동의한 날", "약관 동의일", "약관 동의일시", "서비스 약관 동의일", "서비스 이용약관 동의일", "terms agreed at", "terms accepted at", "terms date", "terms consent date", "tos accepted at"]],
  ["consent_ip", ["동의 ip", "동의 ip 주소", "동의한 ip", "consent ip", "consent ip address"]],
  ["consent_path", ["동의 경로", "받은 경로", "동의받은 경로", "consent path", "consent source"]],
  ["reason", (["ko", "en"] as const).map((l) => t(l, "import.skipReasonCol"))],
];
const roleByName = () => new Map(ROLE_NAMES.flatMap(([role, names]) => names.map((n) => [norm(n), role] as const)));

const channelOf = (n: string): Channel | null => {
  const mail = /메일|mail/.test(n), sms = /문자|sms|mms/.test(n);
  return mail && sms ? "both" : mail ? "mail" : sms ? "sms" : null;
};
// 광고 수신 열: 채널 낱말을 뺀 나머지로 동의, 동의한 날, 거부한 날을 가른다. "수신"이 없으면 광고라는 말과 "동의"가 함께 있어야 하고,
// 광고라는 말도 채널도 없으면 "수신 동의"까지 있어야 광고로 본다. 날짜가 아닌 거부 열("문자 수신거부")은 Y 가 거부라 광고 동의로 읽지 않는다
function adOf(n: string): { role: "ad" | "ad_at" | "ad_off_at"; channel: Channel | null } | null {
  const channel = channelOf(n);
  const rest = n.replace(/이메일|email|메일|mail|문자|sms|mms|및|[,/&+.·]/g, "");
  const ko = /^(광고성?|마케팅|홍보)?(?:정보|메시지)?(?:의)?(?:활용|이용)?(수신)?(?:에?(동의))?(거부|철회)?(?:여부)?(일|일시|일자|날짜|시각|한날|한날짜)?$/.exec(rest);
  if (ko) {
    const [, word, recv, agreed, off, date] = ko;
    if (!(recv && (word || channel || agreed)) && !(word && agreed)) return null;
    if (off) return date ? { role: "ad_off_at", channel } : null;
    return { role: date ? "ad_at" : "ad", channel };
  }
  const en = /^(marketing|ads?|advertising|promotional|promotions?)?(consent(?:ed)?|optin|agree(?:d|ment)?|optout)?(at|date)?$/.exec(rest);
  if (!en || !((en[2] && (en[1] || channel)) || (en[1] && channel))) return null;
  if (en[2] === "optout") return en[3] ? { role: "ad_off_at", channel } : null;
  return { role: en[3] ? "ad_at" : "ad", channel };
}
// 동의 항목 이름이 광고 수신이면 그 채널(이름에 없으면 null), 아니면 undefined
export const adChannelOf = (name: string): Channel | null | undefined => { const ad = adOf(norm(name)); return ad?.role === "ad" ? ad.channel : undefined; };
// "<항목 이름> 동의일", "<항목 이름> 동의한 날"
const ITEM_DATE = /^(.+?)(?:에)?[\s_\-]*(?:동의[\s_\-]*(?:일시|일자|일|한[\s_\-]*날짜|한[\s_\-]*날|날짜|시각)|[\s_\-](?:consent[\s_\-]*date|consented[\s_\-]*at|agreed[\s_\-]*at))$/i;

type Slot = { role: ColRole; channel?: Channel | null; item?: string };
const itemOf = (header: string) => (ITEM_DATE.exec(header)?.[1] ?? header).trim();
const withDetail = (role: ColRole, header: string): Slot =>
  role === "ad" || role === "ad_at" || role === "ad_off_at" ? { role, channel: channelOf(norm(header)) } : role === "consent_at_for" ? { role, item: itemOf(header) } : { role };

// 머리글 문구 -> 열 키 표(한글, 영어, 별칭)
function headerMap(kind: TableKind): Map<string, string> {
  const m = new Map<string, string>();
  for (const col of colsOf(kind)) {
    for (const l of ["ko", "en"] as const) m.set(norm(colLabel(kind, col, l)), col);
    for (const a of [...(ALIASES[`${kind}.${col}`] ?? []), ...(OLD_HEADERS[`${kind}.${col}`] ?? [])]) m.set(norm(a), col);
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
// csvCell 이 수식 막기로 붙인 ' 를 뗀다. 내려받은 파일을 다시 올려도 값이 그대로다
export const unguard = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);
export const toCsv = (rows: unknown[][]) => "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

// 템플릿: UTF-8 BOM, 워크스페이스 언어 머리글, "(예시)" 로 시작하는 예시 두 줄
// 고객 템플릿에는 한 줄에 고객 한 명과 동의한 날을 적는 열, 그리고 이 워크스페이스의 추가 필드 이름(순서대로)이 뒤에 붙는다. 예시 줄의 필드 칸은 비워 둔다
type TplCol = { head: string; ex: [string, string] };
const EX_DATE: [string, string] = ["2025-03-02 14:30", ""];
const dateCols = (locale: Locale): TplCol[] => ["terms_at", "ad_mail_at", "ad_sms_at"].map((k) => ({ head: t(locale, `import.tpl.${k}`), ex: EX_DATE }));
const plainCol = (kind: TableKind, c: string, locale: Locale): TplCol => ({ head: colLabel(kind, c, locale), ex: [t(locale, `import.sample1.${kind}.${c}`), t(locale, `import.sample2.${kind}.${c}`)] });
const fieldCols = (names: string[]): TplCol[] => names.map((head) => ({ head, ex: ["", ""] }));
const render = (cols: TplCol[]) => toCsv([cols.map((c) => c.head), cols.map((c) => c.ex[0]), cols.map((c) => c.ex[1])]);
// 추가 필드와 이름이 같은 열은 필드 열 하나만 둔다
const without = (cols: TplCol[], names: string[]) => cols.filter((c) => !names.some((n) => norm(n) === norm(c.head)));

export function templateCsv(kind: TableKind, locale: Locale, fieldNames: string[] = []): string {
  const base = colsOf(kind).map((c) => plainCol(kind, c, locale));
  return render(kind === "contacts" ? [...base, ...without(dateCols(locale), fieldNames), ...fieldCols(fieldNames)] : base);
}

// 약관과 동의 화면의 템플릿: 고객 연락처와 동의 항목별 동의한 날이 앞이다. 사이트는 화면에서 정해져 있어 열이 없다.
// itemNames 는 그 사이트의 항목 가운데 이용약관, 광고 메일, 광고 문자를 뺀 것이다. 읽을 때 그 항목의 동의일로 알아볼 수 없는 이름은 넣지 않는다
export function consentTemplateCsv(locale: Locale, itemNames: string[] = [], fieldNames: string[] = []): string {
  const items = itemNames.map((item) => ({ head: t(locale, "import.tpl.item_at", { item }), ex: EX_DATE })).filter((c) => contactSlots([c.head], {})[0].role === "consent_at_for");
  return render([
    ...["name", "email", "phone", "external_id"].map((c) => plainCol("contacts", c, locale)),
    ...without([...dateCols(locale), ...items], fieldNames),
    ...["memo", "tags", "send_mail", "send_mail_off_at"].map((c) => plainCol("contacts", c, locale)),
    ...fieldCols(fieldNames),
  ]);
}

export type ParsedRow = { row: number; v: Record<string, string> }; // row: 파일의 줄 번호(머리글이 1)
// extras: 이름을 아는 열 말고 머리글이 있는 열(고객 파일만). 추가 필드 이름과 맞추거나 새 필드, 메모, 건너뛰기를 고른다
export type Stibee = { at: number | null; memo: Set<number>; ad: number; adAt: number; adOff: number | null; sub: number | null };
// columns: 고객 파일의 열마다 자리와 예시 값. extras 는 cols 에 없는 열 전부라 새 자리(광고 수신 등)의 열도 든다. 계획이 새 자리를 쓰면 columns 의 role 이 extra 인 것만 묻는다
export type ParsedFile = { header: string[]; cols: Record<string, number>; rows: ParsedRow[]; cells: Map<number, string[]>; extras: { h: string; i: number }[]; columns: ColInfo[]; stibee?: Stibee };
export type ParseError = { error: "empty" | "missingColumn" | "tooManyRows" | "tooLarge"; columns?: string; limit?: number };

export const isSample = (cells: string[]) => {
  const first = (cells.find((c) => c.trim()) ?? "").trim();
  return ["ko", "en"].some((l) => first.startsWith(t(l as Locale, "import.sample.prefix")));
};

// 고객 파일의 열마다 자리를 정한다. 같은 자리(ad 계열은 채널까지, consent_at_for 는 항목까지)를 두 열이 가리키면
// 사람이 고른 열(columns), 우리 머리글(ko, en), 별칭과 흔한 이름 순이고, 같은 순위면 왼쪽 열이 갖는다. 밀린 열은 extra 다
function contactSlots(header: string[], columns: Record<string, string>): Slot[] {
  const map = headerMap("contacts"), names = roleByName();
  const own = new Set(CONTACT_IMPORT_COLS.flatMap((c) => [colLabel("contacts", c, "ko"), colLabel("contacts", c, "en"), ...(OLD_HEADERS[`contacts.${c}`] ?? [])].map(norm)));
  const found = header.map((h, i): Slot & { rank: number } => {
    const head = h.replace(/^\uFEFF/, "").normalize("NFC").trim(), n = norm(head);
    const pick = Object.hasOwn(columns, i) ? columns[i] : undefined;
    if (head && pick && (COL_ROLES as readonly string[]).includes(pick)) return { ...withDetail(pick as ColRole, head), rank: 0 };
    const col = (map.get(n) ?? names.get(n)) as ColRole | undefined;
    if (col) return { ...withDetail(col, head), rank: own.has(n) ? 1 : 2 };
    const ad = adOf(n);
    if (ad) return { ...ad, rank: 2 };
    if (ITEM_DATE.test(head)) return { role: "consent_at_for", item: itemOf(head), rank: 2 };
    return { role: "extra", rank: 3 };
  });
  const taken = new Set<string>(), out: Slot[] = header.map(() => ({ role: "extra" }));
  for (const { f, i } of found.map((f, i) => ({ f, i })).sort((a, b) => a.f.rank - b.f.rank || a.i - b.i)) {
    const { rank: _rank, ...slot } = f;
    const key = `${slot.role}|${slot.channel ?? ""}|${norm(slot.item ?? "")}`;
    if (slot.role !== "extra" && slot.role !== "reason") { if (taken.has(key)) continue; taken.add(key); }
    out[i] = slot;
  }
  return out;
}

// 수신거부 열의 예, 아니오를 받기 값(off, on)으로 뒤집는다. "받음", "수신거부" 처럼 뜻이 적힌 값은 그대로 readSendMail 이 읽는다
const REFUSED = new Set(["y", "yes", "true", "1", "o", "예", "네"]), NOT_REFUSED = new Set(["n", "no", "false", "0", "x", "아니오", "아니요"]);
const flipRefusal = (v: string) => (REFUSED.has(v.toLowerCase()) ? "off" : NOT_REFUSED.has(v.toLowerCase()) ? "on" : v);

// 파일 하나를 읽는다. 머리글은 한글과 영어 모두, 열 순서는 상관없다. 예시 줄과 빈 줄은 건너뛴다(건너뛴 줄 수에 넣지 않는다).
// columns: 사람이 바꾼 열 자리 { "<열 번호(0부터)>": "<ColRole>" }. 고객 파일에만 쓰고, 모르는 자리 이름은 무시한다
export function readImport(kind: TableKind, text: string, columns: Record<string, string> = {}): ParsedFile | ParseError {
  const all = parseCsv(text);
  const hi = all.findIndex((r) => r.some((c) => c.trim()));
  if (hi < 0) return { error: "empty" };
  const cols: Record<string, number> = {};
  let slots: Slot[] = [];
  if (kind === "contacts") {
    slots = contactSlots(all[hi], columns);
    slots.forEach((x, i) => { if ((CONTACT_IMPORT_COLS as readonly string[]).includes(x.role)) cols[x.role] = i; });
  } else {
    const map = headerMap(kind);
    all[hi].forEach((h, i) => { const k = map.get(norm(h)); if (k && !(k in cols)) cols[k] = i; });
  }
  const stibee = kind === "contacts" ? stibeeOf(all[hi], cols) : undefined;
  // 스티비가 미리 맞춘 열도 사람이 고른 자리를 따른다
  if (stibee) for (const [k, i] of Object.entries(cols)) if (Object.hasOwn(columns, i) && columns[i] !== k && (COL_ROLES as readonly string[]).includes(columns[i])) delete cols[k];
  const refusal = kind === "contacts" && "send_mail" in cols && REFUSE_HEADERS.some((h) => norm(h) === norm(all[hi][cols.send_mail]));
  const need: string[] = kind === "contacts"
    ? (["name", "email", "phone", "external_id"].some((k) => k in cols) ? [] : ["name", "email", "phone", "external_id"])
    : [...["conv", "sender", "at", "body"].filter((k) => !(k in cols)), ...(["email", "phone", "external_id"].some((k) => k in cols) ? [] : ["email"])];
  if (need.length) return { error: "missingColumn", columns: need.map((k) => colLabel(kind, k, "en")).join(", ") };
  const rows: ParsedRow[] = [], cells = new Map<number, string[]>();
  for (let r = hi + 1; r < all.length; r++) {
    const c = kind === "contacts" ? all[r].map(unguard) : all[r];
    if (!c.some((x) => x.trim()) || isSample(c)) continue;
    const v: Record<string, string> = {};
    for (const [k, i] of Object.entries(cols)) v[k] = (c[i] ?? "").trim();
    if (refusal) v.send_mail = flipRefusal(v.send_mail);
    rows.push({ row: r - hi + 1, v });
    cells.set(r - hi + 1, c);
  }
  const limit = kind === "contacts" ? IMPORT_LIMITS.contacts : IMPORT_LIMITS.messages;
  if (rows.length > limit) return { error: "tooManyRows", limit };
  // 내보내기 파일의 끝 두 열(만든 시각, 마지막 방문)은 가져올 때 무시한다
  const ignored = new Set(["createdAt", "lastSeenAt"].flatMap((k) => (["ko", "en"] as const).map((l) => norm(t(l, `import.col.contacts.${k}`)))));
  const known = new Set(Object.values(cols)), seen = new Set<string>(), extras: { h: string; i: number }[] = [], info: ColInfo[] = [];
  if (kind === "contacts") all[hi].forEach((h, i) => {
    const name = h.replace(/^\uFEFF/, "").trim(), key = name.toLowerCase();
    if (!name) return;
    const chosen = Object.hasOwn(columns, i);
    let slot = slots[i];
    if (stibee) { // 스티비의 광고 열은 메일 동의이고, 구독일이 가입일이다
      const own = Object.keys(cols).find((k) => cols[k] === i) as ColRole | undefined;
      const role = i === stibee.ad ? "ad" : i === stibee.adAt ? "ad_at" : i === stibee.adOff ? "ad_off_at" : i === stibee.sub ? "joined_at" : undefined;
      if (!chosen) slot = own ? { role: own } : role ? (role === "joined_at" ? { role } : { role, channel: "mail" }) : slot;
    }
    const extra = !known.has(i) && !ignored.has(norm(name)) && !(stibee && STIBEE_SKIP.has(norm(name))) && slot.role !== "reason" && !seen.has(key);
    if (extra) { seen.add(key); extras.push({ h: name, i }); }
    // 무시하는 열(내보내기의 만든 시각, 스티비의 추가 경로 등)과 이름이 겹친 열은 사람이 고르지 않았으면 내지 않는다
    if (!chosen && slot.role === "extra" && !extra) return;
    info.push({ ...slot, i, header: name, example: rows.map((r) => (cells.get(r.row)![i] ?? "").trim()).find(Boolean) ?? "" });
  });
  return { header: all[hi], cols, rows, cells, extras, columns: info, ...(stibee ? { stibee } : {}) };
}

export const isParseError = (x: ParsedFile | ParseError): x is ParseError => "error" in x;

// 발송 메일 받기 칸의 값. 받음(on), 안 받음(off), 빈 칸(null: 지금 값을 둔다), 못 읽음(bad)
const MAIL_ON = new Set(["받음", "구독중", "구독", "구독함", "발송", "subscribed", "subscribe", "receive", "receiving", "yes", "y", "true", "on", "1", "o"]);
// 동의 열이 철회로 읽는 낱말. 발송 메일 받기도 이 낱말은 안 받음이다(MAIL_OFF 가 그대로 담는다)
export const WITHDRAWN_WORDS = ["거부", "거부함", "철회", "철회함", "수신거부", "수신거부함", "withdrawn", "withdraw", "revoked", "revoke", "unsubscribed", "optout", "optedout"];
const MAIL_OFF = new Set([...WITHDRAWN_WORDS, "안받음", "받지않음", "구독취소", "구독해지", "해지", "unsubscribe", "notreceiving", "no", "n", "false", "off", "0", "x"]);
export function readSendMail(v: string): "on" | "off" | "bad" | null {
  const k = v.normalize("NFC").trim().toLowerCase().replace(/[\s_\-]/g, "");
  if (!k) return null;
  return MAIL_OFF.has(k) ? "off" : MAIL_ON.has(k) ? "on" : "bad";
}

// 메일 끈 시각 칸이 거부를 뜻하는지. 받음이 아닌 줄은 이 칸에 값이 있으면 끈다. 빈 칸, 동의 열이 동의 없음으로 읽는 말, 자리 채움 값은 값이 없는 것이다
const NO_OFF_AT = new Set(["-", "없음", "해당없음", "n/a", "null", "0000-00-00"]);
export const hasOffAt = (v: string) => readAgree(v) !== "no" && !NO_OFF_AT.has(v.normalize("NFC").toLowerCase().replace(/\s+/g, ""));

// 동의 칸의 값(번호 14). yes 는 동의, no 는 동의 없음(기록하지 않는다), withdrawn 은 철회, unknown 은 모르는 값(동의로 치지 않는다)
export type Agree = "yes" | "no" | "withdrawn" | "unknown";
const AGREE: Record<string, Agree> = Object.fromEntries(([
  ["yes", ["y", "예", "네", "동의", "동의함", "true", "1", "o", "yes", "agree", "agreed", "grant", "granted"]],
  ["no", ["", "n", "아니오", "아니요", "미동의", "동의안함", "false", "0", "x", "no"]],
  ["withdrawn", WITHDRAWN_WORDS],
] as [Agree, string[]][]).flatMap(([a, words]) => words.map((w) => [w, a])));
export function readAgree(v: string): Agree {
  const k = v.normalize("NFC").trim().toLowerCase().replace(/\s+/g, "");
  return Object.hasOwn(AGREE, k) ? AGREE[k] : "unknown";
}

// 날짜와 시각을 워크스페이스 시간대로 읽어 UTC ISO 로 바꾼다. 읽는 형식은 docs/import.md 2절.
// 연도가 뒤인 형식(3/1/2026)은 월과 일의 순서를 알 수 없어 읽지 않는다. 동의한 날은 증빙이라 추측하지 않는다
export function parseLocalTime(s: string, tz: string): string | null {
  const text = s.normalize("NFC").trim()
    .replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") // 20260301
    .replace(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?(?=\s|$)/, "$1-$2-$3") // 2026. 3. 1.
    .replace(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일(?=\s|$)/, "$1-$2-$3");
  const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:(?:T|\s)+(?:(오전|오후)\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (!m) return null;
  const [y, mo, d, hh, mi, se] = [m[1], m[2], m[3], m[5] ?? "0", m[6] ?? "0", m[7] ?? "0"].map(Number);
  if (m[4] && (hh < 1 || hh > 12)) return null;
  const h = m[4] ? (hh % 12) + (m[4] === "오후" ? 12 : 0) : hh; // 오전 12시는 0시, 오후 12시는 12시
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
