"use server";
import { settingsCtx } from "@/lib/settings";
import { creditLog, METERS, type LogRow } from "@/lib/credits-data";

// 사용 기록 다음 쪽. 설정 화면과 같은 로그인 확인을 거치고 워크스페이스는 그 확인에서 정해진 것만 쓴다.
export async function loadCreditLog(ws: string, ym: string, meter: string | null, before: number | null): Promise<{ rows: LogRow[]; next: number | null } | null> {
  let ctx;
  try { ctx = await settingsCtx(ws, undefined, "settings/plan/credits"); } catch { return null; }
  const m = meter && ((METERS as readonly string[]).includes(meter) || meter === "pack") ? meter : null;
  return creditLog(ctx.workspace.id, ym, m, before !== null && Number.isFinite(before) ? before : null);
}
