import { NextResponse } from "next/server";
import { unsubscribe } from "@/lib/send-data";

export const dynamic = "force-dynamic";

// 메일 앱의 수신 거부 버튼(RFC 8058 List-Unsubscribe-Post)은 POST, 수신 거부 완료 화면의 "다시 받을게요"는 DELETE.
// 받는 사람 토큰이 곧 권한이다(메일마다 다르고 추측할 수 없다). 고객의 센드 메일 받기 값만 바꾼다.
export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const ok = await unsubscribe((await params).token, true);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
export async function DELETE(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const ok = await unsubscribe((await params).token, false);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
