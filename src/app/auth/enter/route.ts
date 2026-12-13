import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// 콘솔 입구에서 고른 워크스페이스를 q_last_ws 에 남기고 패밀리 첫 화면(/)으로 보낸다.
// 쿠키는 선호일 뿐이다: 패밀리 첫 화면(pickSlug)이 내 워크스페이스인지 다시 확인한다.
export async function GET(req: Request) {
  const ws = new URL(req.url).searchParams.get("ws") ?? "";
  const res = NextResponse.redirect(new URL("/", req.url), { status: 303 });
  if (/^[a-z0-9][a-z0-9-]{0,62}$/i.test(ws)) res.cookies.set("q_last_ws", ws, { path: "/", maxAge: 31536000, sameSite: "lax" });
  return res;
}
