import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/console-auth";

export const dynamic = "force-dynamic";

// 메일 로그인 링크와 구글 로그인 돌아오는 곳
export async function GET(req: Request) {
  const u = new URL(req.url);
  const next = u.searchParams.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/console";
  const code = u.searchParams.get("code");
  const tokenHash = u.searchParams.get("token_hash");
  const type = u.searchParams.get("type");
  const sb = await supabaseServer();
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type: type as "magiclink" | "email" })).error;
  return NextResponse.redirect(new URL(ok ? safeNext : `/login?error=1&next=${encodeURIComponent(safeNext)}`, u.origin));
}
