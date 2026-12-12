import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runLegacyWeekly } from "@/lib/legacy-weekly";

export const dynamic = "force-dynamic";

// 레거시 표 주간 감시(주 1회, Vercel Cron): 줄마다 지난 7일 요청 수를 남기고, 한 주 0 인 301 줄을 끈다.
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  if (!process.env.CRON_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await runLegacyWeekly()), at: new Date().toISOString() });
  } catch (e) {
    console.error("[legacy]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
