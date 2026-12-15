import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { rpc } from "@/lib/db";
import { logDeletion } from "@/lib/privacy";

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
    return NextResponse.json({ ok: true, ...counts, at: new Date().toISOString() });
  } catch (e) {
    console.error("[collect-purge]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
