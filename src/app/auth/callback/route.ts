import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/console-auth";
import { callbackOrigin } from "@/lib/base-url";
import { safeNext } from "@/lib/safe-next";

export const dynamic = "force-dynamic";

// 메일 로그인 링크와 구글 로그인 돌아오는 곳
export async function GET(req: Request) {
  const u = new URL(req.url);
  const next = safeNext(u.searchParams.get("next"));
  const code = u.searchParams.get("code");
  const tokenHash = u.searchParams.get("token_hash");
  const type = u.searchParams.get("type");
  const sb = await supabaseServer();
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type: type as "magiclink" | "email" })).error;
  return NextResponse.redirect(new URL(ok ? next : `/login/expired?next=${encodeURIComponent(next)}`, callbackOrigin(req.headers.get("host"), req.headers.get("x-forwarded-host"))));
}
