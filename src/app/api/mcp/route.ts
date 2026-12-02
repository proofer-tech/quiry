import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { db, must, rpc } from "@/lib/db";
import { sha256 } from "@/lib/settings";
import { registerContacts } from "@/lib/mcp/contacts";
import { registerContactAdmin } from "@/lib/mcp/contact-admin";
import { registerConversations } from "@/lib/mcp/conversations";
import { registerEvents } from "@/lib/mcp/events";
import { registerExport } from "@/lib/mcp/export";
import { registerImport } from "@/lib/mcp/import";
import { registerNotifications } from "@/lib/mcp/notifications";
import { registerWorkspaceSettings } from "@/lib/mcp/workspace-settings";
import { registerSites } from "@/lib/mcp/sites";
import { registerAccount } from "@/lib/mcp/account";
import { guardLocked, type Tok } from "@/lib/mcp/guard";

export const dynamic = "force-dynamic";

// MCP v2: 워크스페이스 API 토큰(api_tokens)으로 인증. 도구마다 토큰의 권한 키로 검사하고,
// 토큰을 만든 계정이 지금도 그 권한을 가진 경우만 허용한다(권한이 줄면 토큰도 같이 준다).
async function lookup(token: string): Promise<Tok | null> {
  if (token.startsWith("qoa_")) return lookupOauth(token);
  const t = must(await db().from("api_tokens").select("id,workspace_id,permission_keys,created_by,revoked_at")
    .eq("token_hash", sha256(token)).maybeSingle()) as { id: string; workspace_id: string; permission_keys: string[]; created_by: string | null; revoked_at: string | null } | null;
  if (!t || t.revoked_at || !t.created_by) return null;
  const raw = await rpc<unknown[]>("account_permissions", { p_account: t.created_by, p_ws: t.workspace_id });
  const held = new Set(raw.map((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions)));
  await db().from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", t.id);
  return { tokenId: t.id, workspaceId: t.workspace_id, accountId: t.created_by, keys: new Set(t.permission_keys.filter((k) => held.has(k))) };
}

// OAuth 액세스 토큰: 가리키는 API 토큰의 지금 권한과 연결한 계정의 지금 권한의 교집합(요청마다 다시 읽는다). 토큰이 폐기되면 못 쓴다.
async function lookupOauth(token: string): Promise<Tok | null> {
  const t = must(await db().from("oauth_tokens").select("id,workspace_id,account_id,api_token_id,revoked_at,access_expires_at,api:api_tokens(permission_keys,revoked_at,workspace_id)")
    .eq("access_hash", sha256(token)).maybeSingle()) as unknown as { id: string; workspace_id: string; account_id: string; api_token_id: string | null; revoked_at: string | null; access_expires_at: string; api: { permission_keys: string[]; revoked_at: string | null; workspace_id: string } | null } | null;
  if (!t || t.revoked_at || new Date(t.access_expires_at).getTime() <= Date.now()) return null;
  if (!t.api_token_id || !t.api || t.api.revoked_at || t.api.workspace_id !== t.workspace_id) return null;
  const raw = await rpc<unknown[]>("account_permissions", { p_account: t.account_id, p_ws: t.workspace_id });
  const held = new Set(raw.map((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions)));
  await db().from("oauth_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", t.id);
  await db().from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", t.api_token_id);
  return { tokenId: t.id, workspaceId: t.workspace_id, accountId: t.account_id, keys: new Set(t.api.permission_keys.filter((k) => held.has(k))) };
}

// 커넥터 목록 아이콘(MCP Implementation.icons). 없으면 클라이언트가 도메인 파비콘 캐시를 써서 예전 로고가 보인다.
// mcp-handler 의 serverInfo 타입은 name, version 만 적혀 있지만 McpServer 에 그대로 넘긴다
const SERVER_INFO = {
  name: "quiry", title: "quiry", version: "2.0.0", websiteUrl: "https://quiry.me",
  icons: [
    { src: "https://quiry.me/brand/quiry-app-icon.svg", mimeType: "image/svg+xml", sizes: ["any"] },
    { src: "https://quiry.me/brand/quiry-app-icon-512.png", mimeType: "image/png", sizes: ["512x512"] },
    { src: "https://quiry.me/brand/quiry-app-icon-192.png", mimeType: "image/png", sizes: ["192x192"] },
  ],
};

const handler = createMcpHandler(
  (server) => {
    guardLocked(server);
    registerConversations(server);
    registerContacts(server);
    registerContactAdmin(server);
    registerEvents(server);
    registerAccount(server);
    registerNotifications(server);
    registerExport(server);
    registerImport(server);
    registerWorkspaceSettings(server);
    registerSites(server);
  },
  { serverInfo: SERVER_INFO },
);

const authed = withMcpAuth(
  handler,
  async (_req, token) => {
    if (!token) return undefined;
    const tok = await lookup(token);
    if (!tok) return undefined;
    return { token, clientId: `${token.startsWith("qoa_") ? "oauth" : "api_token"}:${tok.tokenId}`, scopes: [...tok.keys], extra: { tok } };
  },
  { required: true, resourceMetadataPath: "/.well-known/oauth-protected-resource/api/mcp" },
);

// "필요할 때 로그인": Authorization 헤더가 없으면 tools/call 만 막고(401 + resource_metadata) 나머지(initialize, tools/list 등)는 통과시킨다.
// 헤더가 있으면(잘못된 토큰 포함) 항상 authed 를 거쳐 검증한다. 도구 본문은 tokOf 가 한 번 더 막는다.
async function gate(req: Request): Promise<Response> {
  if (!req.headers.get("authorization") && req.method === "POST") {
    let body: unknown = null;
    try { body = await req.clone().json(); } catch { /* 본문이 JSON 이 아니면 authed 가 처리한다 */ }
    const msgs = Array.isArray(body) ? body : [body];
    const anon = msgs.every((m) => m && typeof m === "object" && (m as { method?: unknown }).method !== "tools/call");
    if (anon) return handler(req);
  }
  return authed(req);
}

export { gate as GET, gate as POST, gate as DELETE };
