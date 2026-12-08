// quiry link 의 도착 주소 키·값(UTM 등) 규칙. 콘솔 편집기(브라우저), 서버 저장, MCP 가 같은 규칙으로 검사한다.
// 규칙(시안 메모 n-link): utm_source, utm_medium, utm_campaign 은 필수라 늘 있고 지울 수 없다.
// 나머지 UTM 예약 키는 '키 추가' 메뉴로만 넣는다. utm_ 로 시작하는 다른 이름과 qlk 는 쓸 수 없다. UTM 값은 소문자로 맞춘다.
// 표, 쿼리, JSON 세 편집 방식은 모두 Pair[] 로 바꿔 같은 검사를 거친다. 주소 전체를 붙여 넣으면 ? 뒤만 읽는다.

export type Pair = [string, string];
export const REQUIRED = ["utm_source", "utm_medium", "utm_campaign"] as const;
export const RESERVED = ["utm_content", "utm_term", "utm_id", "utm_source_platform", "utm_creative_format", "utm_marketing_tactic"] as const;
export const UTM_KEYS: readonly string[] = [...REQUIRED, ...RESERVED];
export const QLK = "qlk";
const KEY_RE = /^[A-Za-z0-9_.\-[\]]{1,64}$/;
export const MAX_PAIRS = 30;
export const MAX_VALUE = 500;

export type PairError = { index: number; key: string; code: "required" | "empty" | "reserved_utm" | "qlk" | "bad_key" | "duplicate" | "too_long" | "too_many" };

export const isRequired = (k: string) => (REQUIRED as readonly string[]).includes(k);
export const isReserved = (k: string) => (RESERVED as readonly string[]).includes(k);
export const isUtm = (k: string) => UTM_KEYS.includes(k);

// UTM 값은 소문자, 앞뒤 공백 없이
export function normValue(k: string, v: string) {
  const s = String(v ?? "").trim();
  return isUtm(k) ? s.toLowerCase() : s;
}

// 필수 키를 맨 앞 순서로 보장한다(값이 없으면 빈 값으로 넣는다). 나머지 순서는 그대로
export function withRequired(pairs: Pair[]): Pair[] {
  const head: Pair[] = REQUIRED.map((k) => [k, pairs.find((p) => p[0] === k)?.[1] ?? ""]);
  return [...head, ...pairs.filter((p) => !isRequired(p[0]))];
}

// 검사. custom 이 true 인 자리(표에서 직접 입력한 키)에 예약 UTM 키를 쓰면 메뉴에서 고르라고 막는다.
export function validate(pairs: Pair[], custom: boolean[] = []): PairError[] {
  const errs: PairError[] = [];
  const seen = new Map<string, number>();
  if (pairs.length > MAX_PAIRS) errs.push({ index: MAX_PAIRS, key: "", code: "too_many" });
  pairs.forEach(([k, v], i) => {
    const key = k.trim();
    if (key.toLowerCase() === QLK) errs.push({ index: i, key, code: "qlk" });
    else if (key.toLowerCase().startsWith("utm_") && (!isUtm(key) || custom[i])) errs.push({ index: i, key, code: "reserved_utm" });
    else if (!KEY_RE.test(key)) errs.push({ index: i, key, code: "bad_key" });
    else if (seen.has(key)) errs.push({ index: i, key, code: "duplicate" });
    else if (isRequired(key) && !v.trim()) errs.push({ index: i, key, code: "empty" });
    else if (v.length > MAX_VALUE) errs.push({ index: i, key, code: "too_long" });
    seen.set(key, i);
  });
  for (const k of REQUIRED) if (!seen.has(k)) errs.push({ index: -1, key: k, code: "required" });
  return errs;
}

// 쿼리 글. 주소 전체면 ? 뒤만, # 뒤는 버린다. 값이 없는 키(a&b=1)는 빈 값
export function parseQuery(text: string): Pair[] {
  let s = text.trim();
  const q = s.indexOf("?");
  if (q >= 0) s = s.slice(q + 1);
  const h = s.indexOf("#");
  if (h >= 0) s = s.slice(0, h);
  const out: Pair[] = [];
  for (const part of s.split(/[&\n]/)) {
    const t = part.trim();
    if (!t) continue;
    const eq = t.indexOf("=");
    const dec = (x: string) => { try { return decodeURIComponent(x.replace(/\+/g, " ")); } catch { return x; } };
    out.push(eq < 0 ? [dec(t), ""] : [dec(t.slice(0, eq)), dec(t.slice(eq + 1))]);
  }
  return out;
}

export const enc = (s: string) => encodeURIComponent(s).replace(/%20/g, "+");
export function toQuery(pairs: Pair[]) {
  return pairs.map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&");
}

export function toJson(pairs: Pair[]) {
  if (!pairs.length) return "{}";
  return `{\n${pairs.map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}`;
}

// JSON 글. 객체만 받고 값은 글자로 바꾼다. 문법이 틀리면 null(편집기가 그 줄을 표시)
export function parseJson(text: string): { pairs: Pair[] } | { error: string; line: number } {
  const s = text.trim() || "{}";
  try {
    const o = JSON.parse(s);
    if (!o || typeof o !== "object" || Array.isArray(o)) return { error: "not_object", line: 1 };
    return { pairs: Object.entries(o).map(([k, v]) => [k, v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)] as Pair) };
  } catch (e) {
    const m = String((e as Error).message).match(/position (\d+)/);
    const pos = m ? Number(m[1]) : s.length;
    return { error: "syntax", line: s.slice(0, pos).split("\n").length };
  }
}

// 도착 주소에 키·값을 붙인다. 도착 주소에 이미 있는 같은 키는 링크 값이 이긴다. qlk 는 맨 끝
export function buildTarget(target: string, pairs: Pair[], qlk?: string | null) {
  const u = new URL(target);
  for (const [k, v] of pairs) if (k) u.searchParams.set(k, v);
  if (qlk) u.searchParams.set(QLK, qlk);
  return u.toString();
}

// 줄일 주소 검사: http(s) 만, 길이 2000. 스킴을 빼고 쓰면 https 를 붙인다. ? 뒤의 키·값은 따로 돌려준다(편집기가 표로 옮긴다)
export function normTarget(raw: string): { url: string; pairs: Pair[] } | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
  const pairs = [...u.searchParams.entries()] as Pair[];
  u.search = "";
  const url = u.toString();
  return url.length > 2000 ? null : { url, pairs };
}

// 랜딩에서 넘어온 주소(url 파라미터) 거르기: http, https 만 받고 나머지는 버린다. 스킴이 없으면 https 를 붙이고 ? 뒤는 그대로 둔다
export function linkPrefill(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim();
  if (!s || s.length > 2000) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    const out = u.toString();
    return out.length > 2000 ? null : out;
  } catch { return null; }
}

// 목록과 카드에 보이는 짧은 도착 주소(스킴, www 없이)
export const shortDest = (url: string) => url.replace(/^https?:\/\//, "").replace(/^www\./, "");
export const domainOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

// 클릭 주소에서 읽어 남기는 값(시안 메모 n-link): UTM 5개와 GA4 확장, 광고 클릭 ID, 네이버 n_*
export const GA4_KEYS = ["utm_id", "utm_source_platform", "utm_creative_format", "utm_marketing_tactic"];
export const CLICK_ID_KEYS = ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "ttclid", "li_fat_id", "twclid"];
export function pickTracking(params: Iterable<[string, string]>) {
  const utm: Record<string, string> = {}, clickIds: Record<string, string> = {};
  for (const [k, v] of params) {
    if (!v) continue;
    const val = v.slice(0, MAX_VALUE);
    if (isUtm(k)) utm[k] = val;
    else if (CLICK_ID_KEYS.includes(k) || /^n_[a-z_]{1,30}$/.test(k)) clickIds[k] = val;
  }
  return { utm, clickIds };
}
