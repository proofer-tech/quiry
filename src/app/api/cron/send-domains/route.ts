import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { checkDue } from "@/lib/send-domains";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 고객사 도메인 인증 확인(10분마다, Vercel Cron): pending 은 72시간까지, verified 는 하루 한 번 SES 에 다시 묻는다.
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  if (!process.env.CRON_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await checkDue()), at: new Date().toISOString() });
  } catch (e) {
    console.error("[send-domains]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
