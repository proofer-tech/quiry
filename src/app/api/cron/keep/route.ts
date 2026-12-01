import { NextResponse } from "next/server";
import { db, must, rpc } from "@/lib/db";
import { purgeWidgetConfig } from "@/lib/widget";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Partner 가 끝나 소유 Free 가 2개 이상인데 7일 안에 고르지 않은 계정: 최근 문의가 들어온 1개를 남기고 나머지를 잠근다(DB 함수 keep_free_auto).
// 하루 한 번(Vercel Cron). 잠근 워크스페이스는 위젯 설정 캐시를 비운다.
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const since = new Date(Date.now() - 600_000).toISOString();
  const accounts = await rpc<number>("keep_free_auto", {});
  const locked = accounts ? must(await db().from("workspaces").select("slug").gte("locked_at", since)) as { slug: string }[] : [];
  await Promise.all(locked.map((w) => purgeWidgetConfig(w.slug)));
  return NextResponse.json({ ok: true, accounts, locked: locked.length, at: new Date().toISOString() });
}
