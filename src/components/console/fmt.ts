// 콘솔 날짜 표기(Asia/Seoul)
const TZ = "Asia/Seoul";
const key = (d: Date) => d.toLocaleDateString("ko-KR", { timeZone: TZ });

export function fmtShort(iso: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (key(d) === key(new Date())) return d.toLocaleTimeString("ko-KR", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  const sameYear = d.toLocaleDateString("ko-KR", { timeZone: TZ, year: "numeric" }) === new Date().toLocaleDateString("ko-KR", { timeZone: TZ, year: "numeric" });
  return d.toLocaleDateString("ko-KR", { timeZone: TZ, ...(sameYear ? {} : { year: "2-digit" }), month: "numeric", day: "numeric" });
}

export function fmtFull(iso: string | null) {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("ko-KR", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("ko-KR", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

export function fmtDay(iso: string) {
  return new Date(iso).toLocaleDateString("ko-KR", { timeZone: TZ, year: "numeric", month: "long", day: "numeric", weekday: "short" });
}
