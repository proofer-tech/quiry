// 사이트(widgets 행) 설정 값 검증. DB 제약(20261129110000_site_settings_scope.sql)과 같은 기준이고, 서버 전용 의존성이 없어 시험에서 바로 읽는다.
// 각 파서는 올바르면 저장할 값(비움은 null), 잘못됐으면 undefined 를 돌려준다.
const chars = (s: string) => [...s].length;
const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);

export const text = (max: number, min = 1) => (v: unknown) => {
  if (v == null || v === "") return null;
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return !s ? null : chars(s) < min || chars(s) > max ? undefined : s;
};
export const oneOf = <T extends string>(...vals: T[]) => (v: unknown) => (vals.includes(v as T) ? (v as T) : undefined);
export const httpUrl = (v: unknown) => {
  const s = text(2048)(v);
  return s === null || (s !== undefined && /^https?:\/\/\S+$/i.test(s)) ? s : undefined;
};
export const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
export const displayName = (v: unknown) => text(60)(v);
export const mailFromName = (v: unknown) => { const s = text(60)(v); return typeof s === "string" && /[<>"\\\r\n,;:@]/.test(s) ? undefined : s; };
export const mailReplyTo = (v: unknown) => {
  const s = text(254)(v);
  return s === null || (s !== undefined && /^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$/.test(s)) ? s : undefined;
};

export function parseHours(v: unknown) {
  const h = v as { tz?: unknown; days?: unknown; start?: unknown; end?: unknown } | null;
  if (!h || typeof h !== "object" || typeof h.tz !== "string" || !h.tz || h.tz.length > 64 || !Array.isArray(h.days)) return undefined;
  const hm = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  if (!h.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return undefined;
  if (typeof h.start !== "string" || typeof h.end !== "string" || !hm.test(h.start) || !hm.test(h.end) || h.start >= h.end) return undefined;
  return { tz: h.tz, days: [...new Set(h.days as number[])].sort(), start: h.start, end: h.end };
}

export function parseContactNotify(v: unknown) {
  const n = v as { channels?: unknown; delaySec?: unknown; minIntervalSec?: unknown; activeWindowSec?: unknown } | null;
  if (!n || typeof n !== "object" || !Array.isArray(n.channels) || !n.channels.every((c) => c === "email" || c === "sms")) return undefined;
  const delaySec = num(n.delaySec, 0, 86400), minIntervalSec = num(n.minIntervalSec, 0, 86400), activeWindowSec = num(n.activeWindowSec, 15, 600);
  if (delaySec === undefined || minIntervalSec === undefined || activeWindowSec === undefined) return undefined;
  return { channels: [...new Set(n.channels as string[])], delaySec, minIntervalSec, activeWindowSec };
}

export function parseOperatorNotify(v: unknown) {
  const debounceSec = num((v as { debounceSec?: unknown } | null)?.debounceSec, 0, 3600);
  return debounceSec === undefined ? undefined : { debounceSec };
}

// 허용 도메인: 줄바꿈, 쉼표, 공백으로 나눈 문자열 또는 배열. 형식에 맞지 않는 항목은 버리고 30개까지
export function parseOrigins(v: unknown): string[] | undefined {
  const list = typeof v === "string" ? v.split(/[\s,]+/) : Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : null;
  if (!list) return undefined;
  return [...new Set(list.map((s) => s.trim().replace(/\/+$/, "")).filter((s) => /^https?:\/\/[a-z0-9.*-]+(:\d+)?$/i.test(s)))].slice(0, 30);
}

// 사이트 이름(내부 key). 설치 코드의 data-widget 값이다
export const siteKey = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{2,40}$/.test(v.trim().toLowerCase()) ? v.trim().toLowerCase() : undefined);

export const INTRO_TITLE_MAX = 80, INTRO_BODY_MAX = 500;

// 요청 본문에서 있는 필드만 골라 검증한다. 하나라도 잘못이면 그 필드 이름을 돌려준다
export type Spec = Record<string, (v: unknown) => unknown>;
export function buildPatch(b: Record<string, unknown>, spec: Spec, cols: Record<string, string> = {}): { patch: Record<string, unknown> } | { bad: string } {
  const patch: Record<string, unknown> = {};
  for (const [k, parse] of Object.entries(spec)) {
    if (!(k in b)) continue;
    const v = parse(b[k]);
    if (v === undefined) return { bad: k };
    patch[cols[k] ?? k] = v;
  }
  return { patch };
}
