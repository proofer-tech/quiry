import { csvCell } from "./import-csv";
import { t, type Locale } from "./i18n";
// 설문 응답 필터. 주소 파라미터 <-> 조건 <-> 응답 거르기. 서버(응답 표)와 클라이언트(값별 응답 수)와 CSV 가 같은 판정을 쓴다.
// 주소: st=open,snoozed,closed  rp=need|done  cu=linked|unverified  from=YYYY-MM-DD  to=YYYY-MM-DD  k.<키>=값(반복, 빈 값은 비어 있음)  t.<키>=<op>:<글>
// 응답이 이어진 고객 id. 확인된 응답이거나 가져온 응답(운영자가 이어 준 것)만 이어진다. 응답 표, 필터, CSV, MCP 가 모두 이 판정을 쓴다
export type Linkable = { contact_id: string | null; contact_verified: boolean; import_id: string | null };
export const linkedId = (r: Linkable) => (r.contact_verified || r.import_id ? r.contact_id : null);
export type FRow = { answers: Record<string, unknown>; submitted_at: string; state: string; reply: string; linked: boolean };
export type TextOp = "inc" | "eq" | "ninc" | "empty" | "nempty";
export type FFilter = { st: string[]; rp: "" | "need" | "done"; cu: "" | "linked" | "unverified"; from: string; to: string; k: Record<string, string[]>; t: Record<string, { op: TextOp; v: string }> };

export const STATES = ["open", "snoozed", "closed"] as const;
export const REPLIES = ["need", "done"] as const;
export const REPLY_CODES = [...REPLIES, "end"] as const;
// 종료한 대화는 마지막이 고객 메시지여도 답장 필요로 세지 않는다. 목록, 패널, CSV, 필터가 모두 이 판정을 쓴다
export const replyOf = (c: { status: string; last_message_sender: string | null } | null | undefined) => (!c ? "" : c.status === "closed" ? "end" : c.last_message_sender === "contact" ? "need" : "done");
// 화면용 라벨
export const stateLabel = (L: Locale, c: string) => t(L, `form.res.state.${c}`);
export const replyLabel = (L: Locale, c: string) => t(L, `form.res.reply.${c}`);
export const opLabel = (L: Locale, c: string) => t(L, `form.res.op.${c}`);
export const TEXT_OPS: TextOp[] = ["inc", "eq", "ninc", "empty", "nempty"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const show = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v));
export const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
export const emptyFilter = (): FFilter => ({ st: [], rp: "", cu: "", from: "", to: "", k: {}, t: {} });

export function parseFilter(get: { all: (k: string) => string[]; keys: () => string[] }): FFilter {
  const f = emptyFilter();
  const one = (k: string) => get.all(k)[0] ?? "";
  f.st = one("st").split(",").filter((s) => (STATES as readonly string[]).includes(s));
  f.rp = one("rp") === "need" || one("rp") === "done" ? (one("rp") as "need" | "done") : "";
  f.cu = one("cu") === "linked" || one("cu") === "unverified" ? (one("cu") as "linked" | "unverified") : "";
  f.from = DAY.test(one("from")) ? one("from") : "";
  f.to = DAY.test(one("to")) ? one("to") : "";
  if (f.from && f.to && f.from > f.to) [f.from, f.to] = [f.to, f.from];
  for (const name of new Set(get.keys())) {
    if (name.startsWith("k.") && name.length > 2) f.k[name.slice(2)] = get.all(name);
    else if (name.startsWith("t.") && name.length > 2) {
      const [op, ...rest] = one(name).split(":"), v = rest.join(":");
      if ((TEXT_OPS as string[]).includes(op) && (v || op === "empty" || op === "nempty")) f.t[name.slice(2)] = { op: op as TextOp, v };
    }
  }
  return f;
}

export function filterParams(f: FFilter): URLSearchParams {
  const n = new URLSearchParams();
  if (f.st.length) n.set("st", f.st.join(","));
  if (f.rp) n.set("rp", f.rp);
  if (f.cu) n.set("cu", f.cu);
  if (f.from) n.set("from", f.from);
  if (f.to) n.set("to", f.to);
  for (const [k, vs] of Object.entries(f.k)) for (const v of vs) n.append(`k.${k}`, v);
  for (const [k, c] of Object.entries(f.t)) n.set(`t.${k}`, `${c.op}:${c.v}`);
  return n;
}

export const filterCount = (f: FFilter) => (f.st.length ? 1 : 0) + (f.rp ? 1 : 0) + (f.cu ? 1 : 0) + (f.from || f.to ? 1 : 0) + Object.keys(f.k).length + Object.keys(f.t).length;

export function matches(r: FRow, f: FFilter): boolean {
  if (f.st.length && !f.st.includes(r.state)) return false;
  if (f.rp && r.reply !== f.rp) return false;
  if (f.cu === "linked" && !r.linked) return false;
  if (f.cu === "unverified" && r.linked) return false;
  if (f.from || f.to) { const d = kstDay(r.submitted_at); if ((f.from && d < f.from) || (f.to && d > f.to)) return false; }
  for (const [key, vs] of Object.entries(f.k)) {
    const a = r.answers?.[key], got = Array.isArray(a) ? a.map(String) : [show(a)];
    const has = got.filter((x) => x !== "");
    if (!vs.some((v) => (v === "" ? has.length === 0 : has.includes(v)))) return false;
  }
  for (const [key, c] of Object.entries(f.t)) {
    const s = show(r.answers?.[key]).trim().toLowerCase(), v = c.v.trim().toLowerCase();
    const ok = c.op === "inc" ? s.includes(v) : c.op === "eq" ? s === v : c.op === "ninc" ? !s.includes(v) : c.op === "empty" ? s === "" : s !== "";
    if (!ok) return false;
  }
  return true;
}

const submitted = (iso: string) => `${kstDay(iso)} ${new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(11, 19)}`;
// 응답 CSV 의 줄. 화면의 CSV 라우트(흘려 보내기)와 MCP(csvOf)가 함께 쓴다. 열: 질문 키 순서, 제출 시각, 대화 상태, 답장, quiry 고객
type CsvRow = Linkable & { answers: Record<string, unknown> | null; submitted_at: string; state: string; reply: string };
const line = (cells: unknown[]) => cells.map(csvCell).join(",") + "\r\n";
// 앞에 BOM 을 붙여 엑셀에서 한글이 깨지지 않게 한다
export const csvHead = (qs: { key: string }[], locale: Locale) =>
  "\uFEFF" + line([...qs.map((k) => k.key), t(locale, "form.csv.submittedAt"), t(locale, "form.csv.state"), t(locale, "form.csv.reply"), t(locale, "form.csv.contact")]);
export function csvLine(qs: { key: string }[], r: CsvRow, names: Map<string, string>, locale: Locale) {
  const label = (k: string, codes: readonly string[], v: string) => (codes.includes(v) ? t(locale, `${k}.${v}`) : "");
  return line([...qs.map((k) => show(r.answers?.[k.key])), submitted(r.submitted_at), label("form.csv.state", STATES, r.state), label("form.csv.reply", REPLY_CODES, r.reply), names.get(linkedId(r) ?? "") ?? ""]);
}
export const csvOf = (qs: { key: string }[], rows: CsvRow[], names: Map<string, string>, locale: Locale = "ko") =>
  csvHead(qs, locale) + rows.map((r) => csvLine(qs, r, names, locale)).join("");
