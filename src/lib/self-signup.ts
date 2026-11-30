import "server-only";
import { db, rpc } from "./db";
import { siteKey } from "./site-settings";
import { needsConsentNotice, acceptConsent } from "./legal-data";

// 셀프 가입: 워크스페이스 + 오너 멤버십 + 첫 위젯. Free 제한과 생성 빈도 제한은 DB 함수(create_free_workspace)가 잠그고 확인한다.
export type StartError = "name" | "slug" | "slugTaken" | "slugReserved" | "url" | "freeLimit" | "rateLimited" | "server";

// 콘솔 경로(/console/<slug>), 위젯 경로(/w/<slug>), 최상위 라우트와 겹치거나 운영상 혼동되는 주소
export const RESERVED_WS = new Set(["console", "api", "docs", "c", "w", "en", "login", "auth", "terms", "privacy", "admin", "app", "www", "new", "start", "settings", "static", "assets", "support", "help", "quiry", "forbidden", "manual", "mcp", "oauth", "channeltalk"]);

export const slugFormat = (s: string) => /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(s);

/** 위젯 사이트 주소에서 호스트와 허용 도메인(origin)을 뽑는다. https 와 http 만, 호스트에 점이 있어야 한다 */
export function parseSiteUrl(raw: string): { host: string; origin: string } | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || u.username || u.password || !/^[a-z0-9.-]+$/.test(u.hostname)) return null;
  return { host: u.hostname.replace(/^www\./, ""), origin: u.origin };
}

/** 호스트로 위젯 key. todaytable.lovable.app -> todaytable-lovable-app */
export const widgetKeyOf = (host: string) => siteKey(host.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)) ?? null;

export async function createFreeWorkspace(owner: { id: string }, input: { name: string; slug: string; url: string }): Promise<{ ok: true; slug: string; widgetKey: string } | { ok: false; error: StartError; field?: "name" | "slug" | "url" }> {
  const name = input.name.trim().slice(0, 60);
  const slug = input.slug.trim().toLowerCase();
  if (!name) return { ok: false, error: "name" };
  if (!slugFormat(slug)) return { ok: false, error: "slug" };
  if (RESERVED_WS.has(slug)) return { ok: false, error: "slugReserved" };
  const site = parseSiteUrl(input.url);
  const key = site && widgetKeyOf(site.host);
  if (!site || !key) return { ok: false, error: "url" };

  const r = await db().rpc("create_free_workspace", { p_owner: owner.id, p_slug: slug, p_name: name, p_widget_key: key, p_widget_name: site.host, p_origins: [site.origin] });
  if (r.error) {
    if (r.error.code === "23505") return { ok: false, error: "slugTaken" };
    if (r.error.message.includes("free_limit")) return { ok: false, error: "freeLimit" };
    if (r.error.message.includes("rate_limited")) return { ok: false, error: "rateLimited" };
    console.error("create_free_workspace", r.error.message);
    return { ok: false, error: "server" };
  }
  const { workspace_id: ws, widget_id: w } = r.data as { workspace_id: string; widget_id: string };
  // 아래는 부가 작업이라 실패해도 만든 워크스페이스는 남긴다(추가 작업은 콘솔에서 다시 할 수 있다)
  await acceptConsentIfNeeded(owner.id, ws).catch(() => null);
  await rpc("set_page_slug", { p_ws: ws, p_widget: w, p_slug: key }).catch(() => null);
  await rpc("emit_event", { p_ws: ws, p_type: "workspace.created", p_agg_type: "workspace", p_agg_id: ws, p_actor: { type: "operator", id: owner.id }, p_payload: { slug, visibility: "internal" } }).catch(() => null);
  await rpc("emit_event", { p_ws: ws, p_type: "widget.created", p_agg_type: "widget", p_agg_id: w, p_actor: { type: "operator", id: owner.id }, p_payload: { widget_id: w, key, name: site.host, visibility: "internal" } }).catch(() => null);
  return { ok: true, slug, widgetKey: key };
}

async function acceptConsentIfNeeded(accountId: string, workspaceId: string) {
  if (await needsConsentNotice(accountId)) await acceptConsent(accountId, workspaceId);
}
