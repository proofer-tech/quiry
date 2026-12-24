import "server-only";
import { db, must, rpc } from "../db";
import { noteWho } from "../access-log";
import { sha256 } from "../settings";
import type { Tok } from "./guard";

// MCP v2: 워크스페이스 API 토큰(api_tokens)으로 인증. 도구마다 토큰의 권한 키로 검사하고,
// 토큰을 만든 계정이 지금도 그 권한을 가진 경우만 허용한다(권한이 줄면 토큰도 같이 준다).
export async function lookupToken(token: string): Promise<Tok | null> {
  if (token.startsWith("qoa_")) return lookupOauth(token);
  const t = must(await db().from("api_tokens").select("id,name,workspace_id,permission_keys,created_by,revoked_at")
    .eq("token_hash", sha256(token)).maybeSingle()) as { id: string; name: string; workspace_id: string; permission_keys: string[]; created_by: string | null; revoked_at: string | null } | null;
  if (!t || t.revoked_at || !t.created_by) return null;
  const raw = await rpc<unknown[]>("account_permissions", { p_account: t.created_by, p_ws: t.workspace_id });
  const held = new Set(raw.map((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions)));
  await db().from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", t.id);
  return { tokenId: t.id, apiTokenId: t.id, apiTokenName: t.name, workspaceId: t.workspace_id, accountId: t.created_by, keys: new Set(t.permission_keys.filter((k) => held.has(k))) };
}

// OAuth 액세스 토큰: 가리키는 API 토큰의 지금 권한과 연결한 계정의 지금 권한의 교집합(요청마다 다시 읽는다). 토큰이 폐기되면 못 쓴다.
async function lookupOauth(token: string): Promise<Tok | null> {
  const t = must(await db().from("oauth_tokens").select("id,workspace_id,account_id,api_token_id,revoked_at,access_expires_at,api:api_tokens(name,permission_keys,revoked_at,workspace_id)")
    .eq("access_hash", sha256(token)).maybeSingle()) as unknown as { id: string; workspace_id: string; account_id: string; api_token_id: string | null; revoked_at: string | null; access_expires_at: string; api: { name: string; permission_keys: string[]; revoked_at: string | null; workspace_id: string } | null } | null;
  if (!t || t.revoked_at || new Date(t.access_expires_at).getTime() <= Date.now()) return null;
  if (!t.api_token_id || !t.api || t.api.revoked_at || t.api.workspace_id !== t.workspace_id) return null;
  const raw = await rpc<unknown[]>("account_permissions", { p_account: t.account_id, p_ws: t.workspace_id });
  const held = new Set(raw.map((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions)));
  await db().from("oauth_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", t.id);
  await db().from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", t.api_token_id);
  return { tokenId: t.id, apiTokenId: t.api_token_id, apiTokenName: t.api.name, workspaceId: t.workspace_id, accountId: t.account_id, keys: new Set(t.api.permission_keys.filter((k) => held.has(k))) };
}


// 토큰별 호출 기록과 상한(분당 rate_per_min, 하루 rate_per_day: api_tokens 열). 통과면 null, 막으면 429 응답.
// 인증을 통과한 모든 API 와 MCP 호출이 api_calls 에 남는다(OAuth 연결도 가리키는 API 토큰 몫으로 센다).
export async function throttle(tok: { apiTokenId: string; accountId?: string; workspaceId?: string }, req: Request): Promise<Response | null> {
  noteWho({ accountId: tok.accountId, workspaceId: tok.workspaceId });
  const wait = await rpc<number>("api_call_take", { p_token: tok.apiTokenId, p_path: new URL(req.url).pathname });
  if (!wait) return null;
  return Response.json({ error: "rate_limited", message: `Too many requests for this token. Retry in ${wait} seconds.` }, { status: 429, headers: { "Retry-After": String(wait) } });
}
