import "server-only";
import { db, must, rpc } from "./db";
import type { ConsoleCtx } from "./console-auth";

export class Forbidden extends Error { constructor(public key: string) { super(`forbidden:${key}`); } }

// 사이트 범위 권한. ctx.can 은 워크스페이스 전체 합집합이라 문의, 고객, 사이트 설정, 알림 권한(scope=site)은 이 함수들로만 판정한다.
// 워크스페이스 권한(member.*, permission_group.*, api_token.manage, workspace.*)은 사이트와 무관하니 계속 assertCan 을 쓴다.
// siteId 가 null 이면 특정 사이트가 아닌 일(사이트 추가)이라 모든 사이트 범위 그룹만 통과한다.
export async function canSite(ctx: ConsoleCtx, key: string, siteId: string | null): Promise<boolean> {
  if (ctx.isOwner) return true;
  if (!ctx.permissions.has(key)) return false; // 어느 그룹에도 키가 없으면 DB 를 부르지 않는다
  return (await rpc<boolean>("account_has_site_permission", { p_account: ctx.account.id, p_ws: ctx.workspace.id, p_site: siteId, p_keys: [key] })) === true;
}
export async function assertCanSite(ctx: ConsoleCtx, key: string, siteId: string | null) {
  if (!(await canSite(ctx, key, siteId))) throw new Forbidden(key);
}

// 로그인한 계정이 keys 중 하나라도 가진 사이트 id 목록(사이드바, 사이트 필터, 내 알림의 받을 사이트). 이 워크스페이스의 사이트만 나온다.
export async function accountSiteIds(ctx: ConsoleCtx, keys: string[]): Promise<string[]> {
  if (ctx.isOwner) return (must(await db().from("widgets").select("id").eq("workspace_id", ctx.workspace.id).order("created_at")) as { id: string }[]).map((w) => w.id);
  if (!keys.some((k) => ctx.permissions.has(k))) return [];
  const rows = await rpc<unknown[]>("account_site_ids", { p_account: ctx.account.id, p_ws: ctx.workspace.id, p_keys: keys });
  return rows.map((r) => (typeof r === "string" ? r : String((r as { account_site_ids: string }).account_site_ids)));
}
