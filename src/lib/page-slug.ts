import "server-only";
import { db } from "./db";

// /c/<주소> 해석: 현재 주소면 그대로, 예전 주소(별칭)면 현재 주소로 넘길 곳을 알려 준다. 없으면 null.
export async function resolvePageSlug(slug: string): Promise<{ widget_id: string; slug: string; moved: boolean } | null> {
  const w = await db().from("widgets").select("id,page_slug").eq("page_slug", slug).maybeSingle();
  if (w.error) throw w.error;
  if (w.data) return { widget_id: w.data.id, slug: w.data.page_slug, moved: false };
  const a = await db().from("widget_page_aliases").select("widget_id").eq("slug", slug).maybeSingle();
  if (a.error) throw a.error;
  if (!a.data) return null;
  const cur = await db().from("widgets").select("page_slug").eq("id", a.data.widget_id).maybeSingle();
  if (cur.error) throw cur.error;
  return cur.data?.page_slug ? { widget_id: a.data.widget_id, slug: cur.data.page_slug, moved: true } : null;
}
