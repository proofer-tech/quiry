import "server-only";
import { db, must, rpc } from "../db";
import { redirect } from "next/navigation";
import { requireAccount, type ConsoleCtx } from "../console-auth";

export type Site = { id: string; key: string; name: string; icon: string | null; domain: string | null };
const host = (u: string | null | undefined) => { try { return u ? new URL(u.includes("://") ? u : `https://${u}`).host : null; } catch { return null; } };

// 사이트(widgets) 목록: 소유자는 전부, 그 밖은 사이트 설정 보기 권한이 닿는 사이트만(권한 범위 밖 사이트는 없는 것으로 친다)
export async function visibleSites(ctx: ConsoleCtx): Promise<Site[]> {
  const rows = must(await db().from("widgets").select("id,key,name,display_name,favicon,favicon_url,favicon_origin,allowed_origins").eq("workspace_id", ctx.workspace.id).order("created_at")) as
    { id: string; key: string; name: string; display_name: string | null; favicon: string | null; favicon_url: string | null; favicon_origin: string | null; allowed_origins: string[] | null }[];
  let ok: Set<string> | null = null;
  if (!ctx.isOwner) {
    const ids = await rpc<string[]>("account_site_ids", { p_account: ctx.account.id, p_ws: ctx.workspace.id, p_keys: ["site.settings.read"] });
    ok = new Set(ids);
  }
  return rows.filter((r) => !ok || ok.has(r.id)).map((r) => ({ id: r.id, key: r.key, name: r.display_name || r.name, icon: r.favicon_url ?? r.favicon, domain: host(r.favicon_origin) ?? host(r.allowed_origins?.[0]) }));
}

// 옛 주소에서 새 주소로: 첫 사이트의 해당 탭으로 보낸다(사이트가 없으면 설정 첫 화면)
export async function redirectToSite(ws: string, tab: string): Promise<never> {
  const ctx = await requireAccount(ws, `/console/${ws}/settings`);
  const first = (await visibleSites(ctx))[0];
  return redirect(first ? `/console/${ws}/settings/sites/${first.key}${tab}` : `/console/${ws}/settings`);
}
