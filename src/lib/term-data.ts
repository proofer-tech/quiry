import "server-only";
import { db, must } from "./db";
import { TEXT_COLS, type PubText } from "./term-public";

// 공개 약관 한 항목: 워크스페이스 주소(slug)와 항목 id 로 찾는다. 배포 메모는 읽지 않는다(D25).
export type PubTerm = { ws: { slug: string; name: string; plan: string; settings: unknown }; item: { id: string; name: string }; texts: PubText[] };
export async function loadPubTerm(slug: string, itemId: string): Promise<PubTerm | null> {
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) return null;
  const ws = must(await db().from("workspaces").select("id,slug,name,plan,settings").eq("slug", slug).maybeSingle()) as { id: string; slug: string; name: string; plan: string; settings: unknown } | null;
  if (!ws) return null;
  const item = must(await db().from("consent_items").select("id,name").eq("workspace_id", ws.id).eq("id", itemId).maybeSingle()) as { id: string; name: string } | null;
  if (!item) return null;
  const texts = must(await db().from("consent_texts").select(TEXT_COLS).eq("workspace_id", ws.id).eq("item_id", item.id).not("published_at", "is", null)) as PubText[];
  return { ws: { slug: ws.slug, name: ws.name, plan: ws.plan, settings: ws.settings }, item, texts };
}
