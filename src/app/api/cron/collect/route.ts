import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { rpc } from "@/lib/db";
import { logDeletion } from "@/lib/privacy";
import { purgeStalePlans } from "@/lib/import-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 수집 임시 고객 정리(Vercel Cron, 매시): 코어 방문으로만 생기고 24시간 동안 방문 기록 말고 아무 기록이 없는 고객을 지운 것으로 표시한다(deleted_at, 행은 남는다). 한 번에 1,000명까지.
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  if (!process.env.CRON_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const counts = await rpc<Record<string, number>>("purge_collect_drafts", { p_limit: 1000 });
    if (counts.soft_deleted) await logDeletion("purge", null, null, { collect_drafts_soft_deleted: counts.soft_deleted });
    // 끝내지 않은 가져오기의 올린 파일과 계획(개인정보)도 여기서 지운다. 하루 한 번의 파기 크론만으로는 24시간을 넘긴다
    const import_files = await purgeStalePlans();
    return NextResponse.json({ ok: true, ...counts, import_files, at: new Date().toISOString() });
  } catch (e) {
    console.error("[collect-purge]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
