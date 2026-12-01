import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runUsageAlerts } from "@/lib/usage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Free 워크스페이스 사용량(첨부 저장량, KST 월 메일 수)이 기준을 넘으면 프루퍼 운영자에게 메일(하루 한 번, Vercel Cron). 막지 않는다.
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  if (!process.env.CRON_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const r = await runUsageAlerts();
  if (r.errors.length) console.error("[usage]", r.errors.join("\n"));
  return NextResponse.json({ ok: r.errors.length === 0, ...r, at: new Date().toISOString() });
}
