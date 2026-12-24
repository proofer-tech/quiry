import { logged } from "@/lib/access-log";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { lookupToken as lookup, throttle } from "@/lib/mcp/auth";
import { registerContacts } from "@/lib/mcp/contacts";
import { registerConsent } from "@/lib/mcp/consent";
import { registerContactAdmin } from "@/lib/mcp/contact-admin";
import { registerConversations } from "@/lib/mcp/conversations";
import { registerEvents } from "@/lib/mcp/events";
import { registerExport } from "@/lib/mcp/export";
import { registerImport } from "@/lib/mcp/import";
import { registerNotifications } from "@/lib/mcp/notifications";
import { registerWorkspaceSettings } from "@/lib/mcp/workspace-settings";
import { registerForms } from "@/lib/mcp/forms";
import { registerFormResponses } from "@/lib/mcp/form-responses";
import { registerSites } from "@/lib/mcp/sites";
import { registerAccount } from "@/lib/mcp/account";
import { registerBilling } from "@/lib/mcp/billing";
import { registerLinks } from "@/lib/mcp/links";
import { registerSend } from "@/lib/mcp/send";
import { guardLocked, leadAlias } from "@/lib/mcp/guard";

export const dynamic = "force-dynamic";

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
    // 고객 서비스(lead) 도구: 기존 이름 그대로, 새 묶음 이름(lead_*)으로도 등록한다
    registerContacts(leadAlias(server));
    registerContactAdmin(leadAlias(server));
    registerConsent(leadAlias(server));
    registerEvents(server);
    registerAccount(server);
    registerLinks(server);
    registerSend(server);
    registerNotifications(server);
    registerExport(server);
    registerImport(server);
    registerWorkspaceSettings(server);
    registerBilling(server);
    registerSites(server);
    registerForms(server);
    registerFormResponses(server);
  },
  // listChanged false: 목록 변경 알림을 보내지 않으므로 subscriptions/listen 대기 연결이 열려 함수를 점유하지 않게 한다
  { serverInfo: SERVER_INFO, capabilities: { tools: { listChanged: false } } },
);

const limits = new WeakMap<Request, Response>();
const authed = withMcpAuth(
  handler,
  async (req, token) => {
    if (!token) return undefined;
    const tok = await lookup(token);
    if (!tok) return undefined;
    const limited = await throttle(tok, req);
    if (limited) { limits.set(req, limited); return undefined; } // withMcpAuth 는 던진 예외를 401 로 바꾸므로 gate 가 꺼내 쓴다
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
  const res = await authed(req);
  return limits.get(req) ?? res;
}

const logGate = logged("mcp", gate);
export { logGate as GET, logGate as POST, logGate as DELETE };
