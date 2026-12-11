import { currentUser, requireAccount } from "@/lib/console-auth";
import { db, must } from "@/lib/db";
import { SiteMark } from "@/components/console/SiteMark";

// 설문 화면(편집, 설정, 응답)에 들어오면 그 설문이 속한 사이트를 쿠키에 남긴다(레일의 설문 버튼이 읽는다). 기본 설문은 ?site= 를 레일이 직접 읽는다.
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  let key: string | null = null;
  if (/^[0-9a-f-]{36}$/i.test(id) && (await currentUser())) {
    const ctx = await requireAccount(ws, undefined, { allowLocked: true }).catch(() => null);
    const f = ctx ? must(await db().from("forms").select("widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { widget_id: string } | null : null;
    if (f) key = (must(await db().from("widgets").select("key").eq("id", f.widget_id).maybeSingle()) as { key: string } | null)?.key ?? null;
  }
  return <>{children}{key ? <SiteMark ws={ws} site={key} /> : null}</>;
}
