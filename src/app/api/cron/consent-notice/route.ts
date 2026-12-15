import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runResultNotices } from "@/lib/consent-result-job";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 처리 결과 자동 통지(10분마다, Vercel Cron): 동의와 철회가 기록되면 설정한 때에 그룹 발송으로 보낸다.
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  if (!process.env.CRON_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await runResultNotices()), at: new Date().toISOString() });
  } catch (e) {
    console.error("[consent-notice]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
