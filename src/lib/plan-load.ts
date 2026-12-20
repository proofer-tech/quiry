import "server-only";
import { db, must } from "./db";
import { setPlanTable, type PlanRow, type PlanTable } from "./plan-table";

// plans, features 표를 읽어 plan-table 의 동기 판정에 넣는다. 60초 캐시, 읽기에 실패하면 이전 값(처음이면 시드)으로 계속한다.
// 서버 경계(콘솔 ctx, 공개 페이지, 잡)에서 판정 전에 await 한다. ponytail: 프로세스마다 60초 지연. 플랜 표를 바꾸면 길어야 1분 뒤 반영된다.
let at = 0, inflight: Promise<void> | null = null;
export function loadPlanTable(): Promise<void> {
  if (Date.now() - at < 60_000) return Promise.resolve();
  return (inflight ??= (async () => {
    try {
      const [p, f] = await Promise.all([db().from("plans").select("*"), db().from("features").select("key,min_plan")]);
      const t: PlanTable = { plans: {}, features: {} };
      for (const r of must(p) as PlanRow[]) t.plans[r.code] = r;
      for (const r of must(f) as { key: string; min_plan: string }[]) t.features[r.key] = r.min_plan;
      if (Object.keys(t.plans).length) { setPlanTable(t); at = Date.now(); }
    } catch { at = Date.now() - 50_000; /* 10초 뒤 다시 */ } finally { inflight = null; }
  })());
}
