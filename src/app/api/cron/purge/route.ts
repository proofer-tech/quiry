import { NextResponse } from "next/server";
import { runPurge } from "@/lib/privacy";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 개인정보 파기 작업(Vercel Cron, 하루 한 번): 확인 코드, 끊긴 푸시 구독, 만료 초대, 오래된 알림 기록, 마지막 연락 3년 지난 대화와 폼 응답, 삭제 예약 30일 지난 워크스페이스
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const r = await runPurge();
  return NextResponse.json({ ok: r.errors.length === 0, ...r, at: new Date().toISOString() });
}
