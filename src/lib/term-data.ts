import "server-only";
import { db, must } from "./db";
import { consentItemByKey } from "./collect";
import { TEXT_COLS, type PubText } from "./term-public";

// 로고는 settings 가 아니라 workspaces.theme.logo.light 에 있다(storeLogo)
const logoOf = (theme: unknown): string | null => { const l = (theme as { logo?: { light?: unknown } } | null)?.logo?.light; return typeof l === "string" && l ? l : null; };

// 공개 약관 한 항목: 워크스페이스 주소(slug)와 항목 id 또는 템플릿 키(privacy, marketing 등)로 찾는다. 배포 메모는 읽지 않는다(D25).
export type PubTerm = { ws: { slug: string; name: string; plan: string; settings: unknown; logoUrl: string | null }; item: { id: string; name: string }; texts: PubText[] };
export async function loadPubTerm(slug: string, itemId: string): Promise<PubTerm | null> {
  if (!/^[\w-]{1,64}$/.test(itemId)) return null;
  const ws = must(await db().from("workspaces").select("id,slug,name,plan,settings,theme").eq("slug", slug).maybeSingle()) as { id: string; slug: string; name: string; plan: string; settings: unknown; theme: unknown } | null;
  if (!ws) return null;
  const item = await consentItemByKey(ws.id, itemId);
  if (!item) return null;
  const texts = must(await db().from("consent_texts").select(TEXT_COLS).eq("workspace_id", ws.id).eq("item_id", item.id).not("published_at", "is", null)) as PubText[];
  return { ws: { slug: ws.slug, name: ws.name, plan: ws.plan, settings: ws.settings, logoUrl: logoOf(ws.theme) }, item, texts };
}

// 공개 약관 목록: 배포한 버전이 하나라도 있는 항목만. 배포 메모는 읽지 않는다(D25).
export type PubList = { ws: PubTerm["ws"]; items: { key: string; name: string; texts: PubText[] }[] };
export async function loadPubList(slug: string): Promise<PubList | null> {
  const ws = must(await db().from("workspaces").select("id,slug,name,plan,settings,theme").eq("slug", slug).maybeSingle()) as { id: string; slug: string; name: string; plan: string; settings: unknown; theme: unknown } | null;
  if (!ws) return null;
  const texts = must(await db().from("consent_texts").select(`item_id,${TEXT_COLS}`).eq("workspace_id", ws.id).not("published_at", "is", null)) as (PubText & { item_id: string })[];
  const ids = [...new Set(texts.map((x) => x.item_id))];
  const items = ids.length ? must(await db().from("consent_items").select("id,name,template_key").eq("workspace_id", ws.id).in("id", ids)) as { id: string; name: string; template_key: string | null }[] : [];
  return {
    ws: { slug: ws.slug, name: ws.name, plan: ws.plan, settings: ws.settings, logoUrl: logoOf(ws.theme) },
    items: items.map((i) => ({ key: i.template_key ?? i.id, name: i.name, texts: texts.filter((x) => x.item_id === i.id) })).sort((a, b) => a.name.localeCompare(b.name, "ko")),
  };
}
