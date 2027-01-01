import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { watchSends } from "@/lib/send-watch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 발송 정지 확인(10분마다, Vercel Cron). 큐와 worker 를 거치지 않는다. 판정과 알림은 lib/send-watch.ts
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  if (!process.env.CRON_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await watchSends()), at: new Date().toISOString() });
  } catch (e) {
    console.error("[send-watch]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
