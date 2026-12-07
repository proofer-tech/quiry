import { INTL_LOCALE, t, type Locale } from "@/lib/i18n";
import type { SendRow } from "@/lib/send-data";

// quiry 센드 콘솔 표기(한국 시간)
const TZ = "Asia/Seoul";
export function dayTime(iso: string, L: Locale) {
  const d = new Date(iso);
  const date = d.toLocaleDateString(INTL_LOCALE[L], { timeZone: TZ, month: "long", day: "numeric", weekday: "short" });
  const time = d.toLocaleTimeString(INTL_LOCALE[L], { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${date} ${time}`;
}
export function monthDay(iso: string, L: Locale) {
  return new Date(iso).toLocaleDateString(INTL_LOCALE[L], { timeZone: TZ, month: "long", day: "numeric" });
}
// 목록의 둘째 줄: 예약 시각, 보낸 날, 고친 날
export function whenLabel(s: Pick<SendRow, "status" | "scheduled_at" | "sent_at" | "updated_at">, L: Locale) {
  if ((s.status === "scheduled" || s.status === "sending") && s.scheduled_at) return t(L, "send.console.list.when.scheduled", { time: dayTime(s.scheduled_at, L) });
  if (s.status === "sent" && s.sent_at) return t(L, "send.console.list.when.sent", { date: monthDay(s.sent_at, L) });
  return t(L, "send.console.list.when.edited", { date: monthDay(s.updated_at, L) });
}
export function stamp(iso: string, L: Locale) {
  return new Date(iso).toLocaleString(INTL_LOCALE[L], { timeZone: TZ, month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
