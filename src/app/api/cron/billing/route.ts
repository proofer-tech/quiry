import { NextResponse } from "next/server";
import { runBilling } from "@/lib/billing";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Business 매달 카드 결제, 유예 만료 강등, 자동 충전. 한 시간마다. PAYAPP_ENABLED 가 꺼져 있으면 아무 일도 하지 않는다.
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await runBilling()), at: new Date().toISOString() });
}
