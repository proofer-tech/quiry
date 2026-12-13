import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/console-auth";
import { callbackOrigin } from "@/lib/base-url";
import { callbackPath } from "@/lib/auth-callback";

export const dynamic = "force-dynamic";

// 메일 로그인 링크와 구글 로그인 돌아오는 곳
export async function GET(req: Request) {
  const path = await callbackPath(new URL(req.url), await supabaseServer());
  return NextResponse.redirect(new URL(path, callbackOrigin(req.headers.get("host"), req.headers.get("x-forwarded-host"))));
}
