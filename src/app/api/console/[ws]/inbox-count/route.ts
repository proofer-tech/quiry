import { NextResponse } from "next/server";
import { requireAccount } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";
import { canReadAny, inboxFacets, type Filter } from "@/lib/console-data";
import { parseInbox } from "@/lib/inbox-filter";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";

// 상세 필터 다이얼로그의 '결과 N건'과 항목 옆 숫자. 주소 키는 받은 문의 화면과 같다(f 포함)
async function GET_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  if (!canReadAny(ctx)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = (["mine", "all", "unassigned", "unread"].includes(sp.f) ? sp.f : "all") as Filter;
  return NextResponse.json(await inboxFacets(ctx, f, parseInbox(sp)));
}

// 인증 서버 오류는 401 이 아닌 503
export const GET = logged("console", authGuard(GET_), () => true);
