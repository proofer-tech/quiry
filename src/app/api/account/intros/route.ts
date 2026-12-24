import { NextResponse } from "next/server";
import { currentUser, ensureAccount } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";
import { db, must, rpc } from "@/lib/db";
import { INTRO_KINDS } from "@/lib/services";

export const dynamic = "force-dynamic";

// 계정별 첫 안내 기록(워크스페이스와 무관). 로그인한 본인 것만 읽고 쓴다.
// 응답: { seen: string[], created_at } - created_at 이 오늘이면 화면이 첫 로그인 세션으로 보고 건너뛴다.

async function view(id: string) {
  const a = must(await db().from("accounts").select("seen_intros,created_at").eq("id", id).maybeSingle()) as { seen_intros: string[]; created_at: string } | null;
  return { seen: a?.seen_intros ?? [], created_at: a?.created_at ?? null };
}

async function GET_() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await ensureAccount(user);
  return NextResponse.json(await view(user.id));
}

async function POST_(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { kind?: string } | null;
  const kind = body?.kind;
  if (!kind || !INTRO_KINDS.includes(kind)) return NextResponse.json({ error: "bad_kind" }, { status: 400 });
  await ensureAccount(user);
  await rpc("mark_intro_seen", { p_account: user.id, p_kind: kind });
  return NextResponse.json(await view(user.id));
}

// 인증 서버 오류는 401 이 아닌 503
export const GET = authGuard(GET_);
export const POST = authGuard(POST_);
