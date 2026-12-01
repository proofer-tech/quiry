import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/console-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  // 로그아웃 뒤 돌아올 같은 사이트 경로(//로 시작하는 바깥 주소는 버린다)
  const next = String((await req.formData().catch(() => null))?.get("next") ?? "");
  const to = next.startsWith("/") && !next.startsWith("//") ? `/login?next=${encodeURIComponent(next)}` : "/login";
  return NextResponse.redirect(new URL(to, req.url), { status: 303 });
}
