import "server-only";
import { db, must } from "./db";
import { TEXT_COLS, type PubText } from "./term-public";
import { loadPlanTable } from "./plan-load";

// 로고는 settings 가 아니라 workspaces.theme.logo.light 에 있다(storeLogo)
const logoOf = (theme: unknown): string | null => { const l = (theme as { logo?: { light?: unknown } } | null)?.logo?.light; return typeof l === "string" && l ? l : null; };

// 공개 약관 한 항목: 워크스페이스 주소(slug)와 항목 id 또는 템플릿 키(privacy, marketing 등)로 찾는다. 배포 메모는 읽지 않는다(D25).
export type PubTerm = { ws: { slug: string; name: string; plan: string; plan_override?: unknown; workspace_app_packs?: { pack: string }[]; settings: unknown; logoUrl: string | null }; item: { id: string; name: string }; texts: PubText[] };
export async function loadPubTerm(slug: string, itemId: string): Promise<PubTerm | null> {
  if (!/^[\w-]{1,64}$/.test(itemId)) return null;
  await loadPlanTable();
  const ws = must(await db().from("workspaces").select("id,slug,name,plan,plan_override,settings,theme,workspace_app_packs(pack)").eq("slug", slug).maybeSingle()) as { id: string; slug: string; name: string; plan: string; plan_override: unknown; workspace_app_packs?: { pack: string }[]; settings: unknown; theme: unknown } | null;
  if (!ws) return null;
  // 공개 주소의 키는 id 이거나 template_key. 같은 키가 사이트마다 있으면 배포한 문구가 있는 항목 중 가장 먼저 만든 것(proofer 사이트)을 연다
  const k = itemId === "marketing" ? "marketing_email" : itemId;
  const cands = must(await db().from("consent_items").select("id,name,template_key").eq("workspace_id", ws.id).eq(/^[0-9a-f-]{36}$/i.test(k) ? "id" : "template_key", k).order("created_at").order("id")) as { id: string; name: string; template_key: string | null }[];
  let item = cands[0];
  if (cands.length > 1) {
    const pub = new Set((must(await db().from("consent_texts").select("item_id").eq("workspace_id", ws.id).in("item_id", cands.map((c) => c.id)).not("published_at", "is", null)) as { item_id: string }[]).map((r) => r.item_id));
    item = cands.find((c) => pub.has(c.id)) ?? cands[0];
  }
  if (!item) return null;
  const texts = must(await db().from("consent_texts").select(TEXT_COLS).eq("workspace_id", ws.id).eq("item_id", item.id).not("published_at", "is", null)) as PubText[];
  return { ws: { slug: ws.slug, name: ws.name, plan: ws.plan, plan_override: ws.plan_override, workspace_app_packs: ws.workspace_app_packs, settings: ws.settings, logoUrl: logoOf(ws.theme) }, item, texts };
}

// 공개 약관 목록: 배포한 버전이 하나라도 있는 항목만. 배포 메모는 읽지 않는다(D25).
export type PubList = { ws: PubTerm["ws"]; items: { key: string; name: string; texts: PubText[] }[] };
export async function loadPubList(slug: string): Promise<PubList | null> {
  await loadPlanTable();
  const ws = must(await db().from("workspaces").select("id,slug,name,plan,plan_override,settings,theme,workspace_app_packs(pack)").eq("slug", slug).maybeSingle()) as { id: string; slug: string; name: string; plan: string; plan_override: unknown; workspace_app_packs?: { pack: string }[]; settings: unknown; theme: unknown } | null;
  if (!ws) return null;
  const texts = must(await db().from("consent_texts").select(`item_id,${TEXT_COLS}`).eq("workspace_id", ws.id).not("published_at", "is", null)) as (PubText & { item_id: string })[];
  const ids = [...new Set(texts.map((x) => x.item_id))];
  const items = ids.length ? must(await db().from("consent_items").select("id,name,template_key").eq("workspace_id", ws.id).in("id", ids)) as { id: string; name: string; template_key: string | null }[] : [];
  return {
    ws: { slug: ws.slug, name: ws.name, plan: ws.plan, plan_override: ws.plan_override, workspace_app_packs: ws.workspace_app_packs, settings: ws.settings, logoUrl: logoOf(ws.theme) },
    // 같은 template_key 가 사이트마다 있으면 주소가 겹치니 id 로 연다
    items: items.map((i) => ({ key: i.template_key && items.filter((x) => x.template_key === i.template_key).length === 1 ? i.template_key : i.id, name: i.name, texts: texts.filter((x) => x.item_id === i.id) })).sort((a, b) => a.name.localeCompare(b.name, "ko")),
  };
}
