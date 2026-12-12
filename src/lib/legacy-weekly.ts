import "server-only";
import { db, must } from "./db";

// 레거시 표 주간 감시. 지난 7일(KST, 오늘 제외) 요청 수를 줄마다 남기고, 0 인 redirect 줄을 끈다.
export type WeeklyRoute = { id: string; mode: "redirect" | "count"; created_at: string };
const DAY = 86_400_000;
export const kstDay = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);

// 순수 판정: 끌 줄 id. count 줄(설치 경로)과 만든 지 7일이 안 된 줄, 요청이 있는 줄은 끄지 않는다
export function pickToDisable(routes: WeeklyRoute[], hits: Record<string, number>, nowMs: number): string[] {
  return routes.filter((r) => r.mode === "redirect" && (hits[r.id] ?? 0) === 0 && nowMs - Date.parse(r.created_at) >= 7 * DAY).map((r) => r.id);
}

export async function runLegacyWeekly(nowMs = Date.now()) {
  const today = kstDay(nowMs), start = kstDay(nowMs - 7 * DAY);
  const routes = must(await db().from("legacy_routes").select("id,mode,created_at").eq("enabled", true)) as WeeklyRoute[];
  const hitRows = must(await db().from("legacy_hits").select("route_id,n").gte("day", start).lt("day", today)) as { route_id: string; n: number }[];
  const hits: Record<string, number> = {};
  for (const h of hitRows) hits[h.route_id] = (hits[h.route_id] ?? 0) + h.n;
  must(await db().from("legacy_weekly").upsert(routes.map((r) => ({ route_id: r.id, week_start: start, n: hits[r.id] ?? 0 })), { onConflict: "route_id,week_start" }));
  const off = pickToDisable(routes, hits, nowMs);
  for (const id of off) {
    // 연속 0 주 수: 이번 주부터 거슬러 올라가며 센다
    const past = must(await db().from("legacy_weekly").select("n").eq("route_id", id).order("week_start", { ascending: false })) as { n: number }[];
    let weeks = 0;
    while (weeks < past.length && past[weeks].n === 0) weeks++;
    must(await db().from("legacy_routes").update({ enabled: false, updated_at: new Date(nowMs).toISOString() }).eq("id", id));
    must(await db().from("legacy_disabled").insert({ route_id: id, weeks: Math.max(weeks, 1) }));
  }
  return { recorded: routes.length, disabled: off };
}
