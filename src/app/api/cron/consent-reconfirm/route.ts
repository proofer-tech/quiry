import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconfirmDaily } from "@/lib/consent-reconfirm-job";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 동의 2년 재확인 안내(하루 한 번, Vercel Cron): 동의 2년 도래 고객에게 설정한 날 전부터 한 번 보낸다. 대상과 순서는 lib/consent-reconfirm.ts.
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  if (!process.env.CRON_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await reconfirmDaily()), at: new Date().toISOString() });
  } catch (e) {
    console.error("[consent-reconfirm]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
