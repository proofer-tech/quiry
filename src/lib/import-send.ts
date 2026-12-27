// 지난 발송 가져오기의 파일 읽기, 템플릿, 계획. 콘솔과 MCP 가 같이 쓰는 순수 함수라 DB 를 보지 않는다
// (이미 가져온 발송은 호출자가 읽어 existing 으로 넘긴다). CSV 내용은 데이터로만 다룬다.
import { t, type Locale } from "./i18n";
import { IMPORT_LIMITS, isSample, normHeader, parseCsv, parseLocalTime, toCsv, unguard } from "./import-csv";
import type { Skip } from "./import";

// 보낸 날은 워크스페이스 시간대와 상관없이 한국 날짜다
const KST = "Asia/Seoul";
const SUBJECT_MAX = 200;
const PREVIEW = 7;

const COLS = ["subject", "sent_at", "recipients", "open_rate", "click_rate"] as const;
type Col = (typeof COLS)[number] | "open_count" | "click_count";

// 앞에 적은 이름이 이긴다(발송 성공이 있으면 발송 수, 발송 대상보다 먼저 받은 사람 수로 쓴다)
const ALIASES: Record<Col, string[]> = {
  subject: ["메일 제목", "이메일 제목", "뉴스레터 제목", "email subject", "subject line", "title", "캠페인명", "캠페인 이름", "campaign name", "campaign"],
  sent_at: ["발송일", "발송일시", "발송 일시", "발송일자", "발송 날짜", "발송 시각", "발송시간", "보낸 날짜", "보낸 시각", "sent date", "send date", "sent", "date"],
  recipients: ["받은 사람", "수신자 수", "수신자", "발송 성공", "발송 성공 수", "성공 수", "successful deliveries", "delivered", "recipients", "발송 수", "발송 대상", "total recipients"],
  open_rate: ["오픈율", "오픈 비율", "열람 비율", "opens rate", "unique open rate"],
  click_rate: ["클릭율", "클릭 비율", "ctr", "click-through rate", "unique click rate"],
  open_count: ["열람 수", "오픈 수", "열람", "오픈", "오픈 성공", "opens", "unique opens", "opened"],
  click_count: ["클릭 수", "클릭", "clicks", "unique clicks", "clicked"],
};

// "오픈율(%)" 처럼 단위를 붙인 머리글도 받는다
const headKey = (s: string) => normHeader(s).replace(/%/g, "");
const label = (c: (typeof COLS)[number], L: Locale) => t(L, `import.col.sends.${c}`);

// row: 파일의 줄 번호(머리글이 1). date: 한국 날짜, time: 파일에 적힌 시각(없으면 null)
// sent_at: 시각이 없으면 한국 시각 정오, 아직 오지 않은 시각이면 지금. 비율은 0-100(%)
export type SendRow = { row: number; subject: string; date: string; time: string | null; sent_at: string; recipients: number | null; open_rate: number | null; click_rate: number | null };
export type SendExisting = { subject: string; sent_at: string };
export type SendPlan = {
  file_name: string; header: string[];
  // 반영에는 rows(읽은 줄 전부)를 넘긴다. 이미 있는 줄을 빼고 넘기면 DB 가 한 번 더 빼서 덜 들어간다
  rows: SendRow[];
  skips: Skip[];          // skipsCsv 에 그대로 넣는다
  count: number;          // 가져오는 발송
  existing: number;       // 이미 있는 발송
  from: string | null; to: string | null; period: string | null; // 가져오는 발송의 첫 날, 끝 날, "2025. 3. - 2026. 11."
  avg_open_rate: number | null;                                   // 열람률이 있는 메일의 단순 평균
  preview: SendRow[];     // 보낸 날이 늦은 일곱 개
};
export type SendPlanFail = { error: "empty" | "missingColumn" | "tooManyRows"; message: string };

export function sendTemplateCsv(L: Locale): string {
  return toCsv([COLS.map((c) => label(c, L)), ...[1, 2].map((n) => COLS.map((c) => t(L, `import.sample${n}.sends.${c}`)))]);
}

const two = (n: number) => String(n).padStart(2, "0");
export const kstDate = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10);
export const sendKey = (subject: string, date: string) => `${date}\n${cutSubject(subject)}`;
function cutSubject(s: string) {
  return Array.from(s.normalize("NFC").replace(/[\r\n\t]+/g, " ").trim()).slice(0, SUBJECT_MAX).join("").trim();
}

const blank = (s: string) => s === "" || s === "-";
const round = (n: number) => Math.round(n * 100) / 100;
// "1,204명" 같은 수. 빈칸은 null, 읽을 수 없으면 NaN
function readCount(s: string): number | null {
  if (blank(s)) return null;
  const v = s.replace(/[,\s]|명$|건$|회$/g, "");
  return /^\d+$/.test(v) ? Number(v) : NaN;
}
function readRate(s: string): { n: number; percent: boolean } | null {
  if (blank(s)) return null;
  const v = s.replace(/[,\s]/g, "");
  const percent = v.endsWith("%");
  const body = percent ? v.slice(0, -1) : v;
  return { n: /^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(body) ? Number(body) : NaN, percent };
}

function periodOf(from: string, to: string, L: Locale): string {
  const one = (d: string) => L === "ko"
    ? `${Number(d.slice(0, 4))}. ${Number(d.slice(5, 7))}.`
    : new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  return `${one(from)} - ${one(to)}`;
}

export function planSendImport(text: string, opts: { L: Locale; existing?: SendExisting[]; fileName?: string; now?: Date }): SendPlan | SendPlanFail {
  const { L, existing = [], fileName = "", now = new Date() } = opts;
  const fail = (error: SendPlanFail["error"], columns = ""): SendPlanFail => ({ error, message: t(L, `import.err.${error}`, { columns, limit: String(IMPORT_LIMITS.sends) }) });
  const all = parseCsv(text);
  const hi = all.findIndex((r) => r.some((c) => c.trim()));
  if (hi < 0) return fail("empty");

  const heads = all[hi].map(headKey);
  const cols: Partial<Record<Col, number>> = {};
  const used = new Set<number>();
  // 우리 머리글(ko, en)을 먼저 모두 맞추고, 남은 열에서 별칭을 찾는다
  const take = (col: Col, names: string[]) => {
    if (cols[col] !== undefined) return;
    for (const name of names) {
      const i = heads.findIndex((h, x) => h === headKey(name) && !used.has(x));
      if (i >= 0) { cols[col] = i; used.add(i); return; }
    }
  };
  for (const c of COLS) take(c, [label(c, "ko"), label(c, "en")]);
  for (const c of Object.keys(ALIASES) as Col[]) take(c, ALIASES[c]);
  const need = (["subject", "sent_at"] as const).filter((c) => cols[c] === undefined);
  if (need.length) return fail("missingColumn", need.map((c) => label(c, L)).join(", "));

  const body = all.slice(hi + 1)
    .map((c, i) => ({ c: c.map(unguard), row: i + 2 }))
    .filter(({ c }) => c.some((x) => x.trim()) && !isSample(c));
  if (!body.length) return fail("empty");
  if (body.length > IMPORT_LIMITS.sends) return fail("tooManyRows");
  const get = (c: string[], col: Col) => (cols[col] === undefined ? "" : (c[cols[col]!] ?? "").trim());

  // 0.44 처럼 적은 비율: 열람률 열의 값이 % 없이 모두 1 이하일 때만 100 배. 클릭률은 1% 아래일 수 있어 그때만 함께 곱한다
  const opens = body.map(({ c }) => readRate(get(c, "open_rate"))).filter((r) => r !== null && !Number.isNaN(r.n)) as { n: number; percent: boolean }[];
  const decimal = opens.length > 0 && opens.every((r) => !r.percent && r.n <= 1);

  const today = kstDate(now.toISOString());
  const rows: SendRow[] = [], skips: Skip[] = [];
  for (const { c, row } of body) {
    const skip = (key: string, field?: (typeof COLS)[number]) => { skips.push({ row, reason: t(L, `import.skip.send.${key}`, field ? { field: label(field, L) } : {}), cells: c }); };
    const subject = cutSubject(get(c, "subject"));
    if (!subject) { skip("noSubject"); continue; }
    const rawAt = get(c, "sent_at");
    if (blank(rawAt)) { skip("noDate"); continue; }
    const at = parseLocalTime(rawAt, KST);
    if (!at) { skip("badDate"); continue; }
    const date = kstDate(at);
    if (date > today) { skip("future"); continue; }
    const kst = new Date(Date.parse(at) + 9 * 3600_000);
    const time = /\d:\d{2}/.test(rawAt) ? `${two(kst.getUTCHours())}:${two(kst.getUTCMinutes())}` : null;
    const sent = time ? at : new Date(`${date}T12:00:00+09:00`).toISOString();

    const recipients = readCount(get(c, "recipients"));
    if (Number.isNaN(recipients)) { skip("recipients"); continue; }

    // 비율 열이 비어 있으면 열람 수, 클릭 수를 받은 사람 수로 나눈다
    const rate = (col: "open_rate" | "click_rate", countCol: "open_count" | "click_count"): number | null | "unreadable" | "range" => {
      const r = readRate(get(c, col));
      let n: number;
      if (r) {
        if (Number.isNaN(r.n)) return "unreadable";
        n = decimal && !r.percent ? r.n * 100 : r.n;
      } else {
        const count = readCount(get(c, countCol));
        if (count === null || !recipients) return null;
        if (Number.isNaN(count)) return "unreadable";
        n = (count / recipients) * 100;
      }
      return n < 0 || n > 100 ? "range" : round(n);
    };
    const open = rate("open_rate", "open_count");
    if (typeof open === "string") { skip(open, "open_rate"); continue; }
    const click = rate("click_rate", "click_count");
    if (typeof click === "string") { skip(click, "click_rate"); continue; }

    rows.push({ row, subject, date, time, sent_at: sent > now.toISOString() ? now.toISOString() : sent, recipients, open_rate: open, click_rate: click });
  }

  // 원문 12: 같은 제목과 같은 보낸 날은 이미 있는 개수만큼만 이미 있는 것으로 본다
  const have = new Map<string, number>();
  for (const e of existing) { const k = sendKey(e.subject, kstDate(e.sent_at)); have.set(k, (have.get(k) ?? 0) + 1); }
  const fresh = rows.filter((r) => {
    const k = sendKey(r.subject, r.date), n = have.get(k) ?? 0;
    if (n) have.set(k, n - 1);
    return !n;
  });

  const latest = [...fresh].sort((a, b) => (a.sent_at < b.sent_at ? 1 : a.sent_at > b.sent_at ? -1 : a.row - b.row));
  const from = latest.at(-1)?.date ?? null, to = latest[0]?.date ?? null;
  const rates = fresh.flatMap((r) => r.open_rate ?? []);
  return {
    file_name: fileName, header: all[hi], rows, skips,
    count: fresh.length, existing: rows.length - fresh.length,
    from, to, period: from && to ? periodOf(from, to, L) : null,
    avg_open_rate: rates.length ? round(rates.reduce((a, b) => a + b, 0) / rates.length) : null,
    preview: latest.slice(0, PREVIEW),
  };
}
