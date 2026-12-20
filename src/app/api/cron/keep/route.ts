import { NextResponse } from "next/server";
import { db, must, rpc } from "@/lib/db";
import { purgeWidgetConfig } from "@/lib/widget";
import { sendKeepNotices } from "@/lib/keep-notice";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Business 가 끝나 소유 Free 가 2개 이상인데 7일 안에 고르지 않은 계정: 최근 문의가 들어온 1개를 남기고 나머지를 잠근다(DB 함수 keep_free_auto).
// 그 전에 소유자 안내 메일(첫 메일, 3일 남았을 때 한 번 더)을 보낸다. 하루 한 번(Vercel Cron). 잠근 워크스페이스는 위젯 설정 캐시를 비운다.
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const notices = await sendKeepNotices(); // 자동 선택보다 먼저: 첫 메일을 보낸 시각부터 7일을 센다
  const since = new Date(Date.now() - 600_000).toISOString();
  const accounts = await rpc<number>("keep_free_auto", {});
  const locked = accounts ? must(await db().from("workspaces").select("slug").gte("locked_at", since)) as { slug: string }[] : [];
  await Promise.all(locked.map((w) => purgeWidgetConfig(w.slug)));
  return NextResponse.json({ ok: true, accounts, notices, locked: locked.length, at: new Date().toISOString() });
}
