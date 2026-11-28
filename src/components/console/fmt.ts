import { INTL_LOCALE, type Locale } from "@/lib/i18n";

// 콘솔 날짜 표기(Asia/Seoul). 마지막 인자 locale 은 생략하면 ko
const TZ = "Asia/Seoul";
const key = (d: Date, L: string) => d.toLocaleDateString(L, { timeZone: TZ });

export function fmtShort(iso: string | null, locale: Locale = "ko") {
  if (!iso) return "-";
  const L = INTL_LOCALE[locale], d = new Date(iso);
  if (key(d, L) === key(new Date(), L)) return d.toLocaleTimeString(L, { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  const sameYear = d.toLocaleDateString(L, { timeZone: TZ, year: "numeric" }) === new Date().toLocaleDateString(L, { timeZone: TZ, year: "numeric" });
  return d.toLocaleDateString(L, { timeZone: TZ, ...(sameYear ? {} : { year: "2-digit" }), month: "numeric", day: "numeric" });
}

export function fmtFull(iso: string | null, locale: Locale = "ko") {
  const L = INTL_LOCALE[locale];
  if (!iso) return "-";
  return new Date(iso).toLocaleString(L, { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function fmtTime(iso: string, locale: Locale = "ko") {
  const L = INTL_LOCALE[locale];
  return new Date(iso).toLocaleTimeString(L, { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

export function fmtDay(iso: string, locale: Locale = "ko") {
  const L = INTL_LOCALE[locale];
  return new Date(iso).toLocaleDateString(L, { timeZone: TZ, year: "numeric", month: "long", day: "numeric", weekday: "short" });
}

// 아바타 글자: 이름이나 연락처의 첫 글자, 알 수 없는 고객은 "?"
export function initial(label: string | null | undefined) {
  if (!label || label === "이름 없는 고객") return "?";
  return label.slice(0, 1).toUpperCase();
}

export function deviceLabel(ua: string | null) {
  if (!ua) return "알 수 없는 기기";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "기기";
  const br = /Edg\//.test(ua) ? "Edge" : /Whale/.test(ua) ? "Whale" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "";
  return `${os}${br ? ` · ${br}` : ""}`;
}
