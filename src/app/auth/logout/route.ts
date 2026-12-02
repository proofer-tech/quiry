import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/console-auth";
import { safeNext } from "@/lib/safe-next";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  // 로그아웃 뒤 돌아올 같은 사이트 경로(바깥 주소는 safeNext 가 버린다)
  const next = String((await req.formData().catch(() => null))?.get("next") ?? "");
  const safe = safeNext(next, "");
  const to = safe ? `/login?next=${encodeURIComponent(safe)}` : "/login";
  return NextResponse.redirect(new URL(to, req.url), { status: 303 });
}
