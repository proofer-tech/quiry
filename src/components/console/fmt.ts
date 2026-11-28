import { createElement, Fragment, type ReactNode } from "react";
import { en, INTL_LOCALE, ko, t, type Locale } from "@/lib/i18n";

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

// {name} 자리표시자에 JSX 를 끼워 넣는다(kbd 같은 요소가 문장 안에 있을 때)
export function tjsx(s: string, parts: Record<string, ReactNode>): ReactNode[] {
  return s.split(/(\{\w+\})/).map((p, i) => { const k = /^\{(\w+)\}$/.exec(p)?.[1]; return createElement(Fragment, { key: i }, k && k in parts ? parts[k] : p); });
}

// 아바타 글자: 이름이나 연락처의 첫 글자, 알 수 없는 고객은 "?"(이름 없는 고객 문구는 어느 언어든 같은 것으로 본다)
const UNNAMED = "console.common.unnamedCustomer";
export function initial(label: string | null | undefined) {
  if (!label || label === ko[UNNAMED] || label === en[UNNAMED]) return "?";
  return label.slice(0, 1).toUpperCase();
}

export function deviceLabel(ua: string | null, locale: Locale = "ko") {
  if (!ua) return t(locale, "console.common.device.unknown");
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : t(locale, "console.common.device.generic");
  const br = /Edg\//.test(ua) ? "Edge" : /Whale/.test(ua) ? "Whale" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "";
  return `${os}${br ? ` · ${br}` : ""}`;
}
