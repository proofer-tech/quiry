import { INTL_LOCALE, t, type Locale } from "@/lib/i18n";

// quiry link 콘솔 표기(한국 시간). 기기, 브라우저는 저장된 값(link-click.ts parseUa)을 화면 이름으로 바꾼다
const TZ = "Asia/Seoul";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

// 12월 1일(올해가 아니면 연도까지)
export function monthDay(iso: string, L: Locale) {
  const d = new Date(iso);
  const same = d.toLocaleDateString("en-CA", { timeZone: TZ, year: "numeric" }) === new Date().toLocaleDateString("en-CA", { timeZone: TZ, year: "numeric" });
  return d.toLocaleDateString(INTL_LOCALE[L], { timeZone: TZ, ...(same ? {} : { year: "numeric" }), month: "long", day: "numeric" });
}

// 오늘 14:20, 어제 22:41, 12월 1일 09:30
export function clickTime(iso: string, L: Locale) {
  const d = new Date(iso), now = new Date();
  const time = d.toLocaleTimeString(INTL_LOCALE[L], { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const k = dayKey(d);
  if (k === dayKey(now)) return t(L, "link.console.time.today", { time });
  if (k === dayKey(new Date(now.getTime() - 86400000))) return t(L, "link.console.time.yesterday", { time });
  return t(L, "link.console.time.other", { date: monthDay(iso, L), time });
}

export function deviceName(v: string | null | undefined, L: Locale) {
  return v === "mobile" || v === "desktop" || v === "tablet" ? t(L, `link.device.${v}`) : t(L, "link.console.detail.unknown");
}
export function browserName(v: string | null | undefined, L: Locale) {
  if (!v) return t(L, "link.console.detail.unknown");
  if (v === "in-app") return t(L, "link.browser.inApp");
  if (v === "Samsung Internet") return t(L, "link.browser.samsung");
  return v;
}
export function countryName(code: string | null | undefined, L: Locale) {
  if (!code) return t(L, "link.console.detail.unknown");
  try { return new Intl.DisplayNames([INTL_LOCALE[L]], { type: "region" }).of(code.toUpperCase()) ?? code; } catch { return code; }
}
