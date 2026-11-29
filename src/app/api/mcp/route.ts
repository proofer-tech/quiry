import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import { db, must, rpc } from "@/lib/db";
import { maskIdentity } from "@/lib/identity";
import { sha256 } from "@/lib/settings";
import { t as tr } from "@/lib/i18n";

// 도구 설명을 읽는 쪽은 LLM 이라 영어로 고정한다
const T = (k: string, v?: Record<string, string>) => tr("en", k, v);

export const dynamic = "force-dynamic";

// MCP v2: 워크스페이스 API 토큰(api_tokens)으로 인증. 도구마다 토큰의 권한 키로 검사하고,
// 토큰을 만든 계정이 지금도 그 권한을 가진 경우만 허용한다(권한이 줄면 토큰도 같이 준다).
type Tok = { tokenId: string; workspaceId: string; accountId: string; keys: Set<string> };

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

// OAuth 액세스 토큰: api_tokens 와 같은 규칙(동의한 권한 키와 동의한 계정의 현재 권한의 교집합, 워크스페이스 범위)
async function lookupOauth(token: string): Promise<Tok | null> {
  const t = must(await db().from("oauth_tokens").select("id,workspace_id,permission_keys,account_id,revoked_at,access_expires_at")
    .eq("access_hash", sha256(token)).maybeSingle()) as { id: string; workspace_id: string; permission_keys: string[]; account_id: string; revoked_at: string | null; access_expires_at: string } | null;
  if (!t || t.revoked_at || new Date(t.access_expires_at).getTime() <= Date.now()) return null;
  const raw = await rpc<unknown[]>("account_permissions", { p_account: t.account_id, p_ws: t.workspace_id });
  const held = new Set(raw.map((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions)));
  await db().from("oauth_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", t.id);
  return { tokenId: t.id, workspaceId: t.workspace_id, accountId: t.account_id, keys: new Set(t.permission_keys.filter((k) => held.has(k))) };
}

const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });
const denied = (k: string) => ({ isError: true, content: [{ type: "text" as const, text: T("mcp.error.permissionDenied", { permission: k }) }] });

function tokOf(ctx: unknown): Tok {
  const info = (ctx as { http?: { authInfo?: { extra?: { tok?: Tok } } } })?.http?.authInfo?.extra?.tok;
  if (!info) throw new Error("unauthorized");
  return info;
}

async function convInWs(id: string, ws: string) {
  const c = must(await db().from("conversations").select("*").eq("id", id).eq("workspace_id", ws).maybeSingle()) as Record<string, unknown> | null;
  if (!c) throw new Error("conversation_not_found");
  return c;
}

async function identitiesOf(contactIds: string[], pii: boolean) {
  if (!contactIds.length) return new Map<string, { kind: string; value: string; verified: boolean }[]>();
  const rows = must(await db().from("contact_identities").select("contact_id,kind,value,verified_at").in("contact_id", contactIds)) as
    { contact_id: string; kind: string; value: string; verified_at: string | null }[];
  const m = new Map<string, { kind: string; value: string; verified: boolean }[]>();
  for (const r of rows) m.set(r.contact_id, [...(m.get(r.contact_id) ?? []), { kind: r.kind, value: pii ? r.value : maskIdentity(r.kind, r.value), verified: !!r.verified_at }]);
  return m;
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool("list_conversations", {
      title: T("mcp.listConversations.title"),
      description: T("mcp.listConversations.description"),
      inputSchema: z.object({
        status: z.enum(["open", "snoozed", "closed", "all"]).default("open"),
        widget: z.string().optional().describe(T("mcp.listConversations.param.widget")),
        unread_only: z.boolean().default(false),
        since: z.string().optional().describe(T("mcp.listConversations.param.since")),
        limit: z.number().int().min(1).max(200).default(50),
      }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.read.all")) return denied("conversation.read.all");
      let q = db().from("conversations").select("id,status,widget_id,contact_id,assignee_account_id,last_message_at,last_message_preview,last_message_sender,operator_unread_count,source,created_at, contact:contacts(name), widget:widgets(key)")
        .eq("workspace_id", t.workspaceId).order("operator_unread_count", { ascending: false }).order("last_message_at", { ascending: false }).limit(a.limit);
      if (a.status !== "all") q = q.eq("status", a.status);
      if (a.unread_only) q = q.gt("operator_unread_count", 0);
      if (a.since) q = q.gte("last_message_at", a.since);
      let rows = must(await q) as unknown as Record<string, unknown>[];
      if (a.widget) rows = rows.filter((r) => (r.widget as { key?: string } | null)?.key === a.widget);
      return json(rows);
    });

    server.registerTool("get_conversation", {
      title: T("mcp.getConversation.title"),
      description: T("mcp.getConversation.description"),
      inputSchema: z.object({ id: z.string().uuid(), mark_read: z.boolean().default(false) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.read.all")) return denied("conversation.read.all");
      const c = await convInWs(a.id, t.workspaceId);
      const msgs = must(await db().from("messages").select("id,sender_type,kind,body,attachments,created_at,sender_account_id").eq("conversation_id", a.id).order("created_at"));
      const contact = must(await db().from("contacts").select("id,name,memo,external_id,last_seen_at,created_at").eq("id", c.contact_id as string).single());
      const ids = await identitiesOf([c.contact_id as string], t.keys.has("contact.pii.read"));
      if (a.mark_read) await rpc("cmd_operator_read", { p_account: t.accountId, p_conversation: a.id });
      return json({ conversation: { ...c, raw: undefined }, contact: { ...(contact as unknown as Record<string, unknown>), identities: ids.get(c.contact_id as string) ?? [] }, messages: msgs });
    });

    server.registerTool("reply", {
      title: T("mcp.reply.title"),
      description: T("mcp.reply.description"),
      inputSchema: z.object({ id: z.string().uuid(), body: z.string().min(1).max(8000) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.reply")) return denied("conversation.reply");
      await convInWs(a.id, t.workspaceId);
      return json(await rpc("cmd_operator_send", { p_account: t.accountId, p_conversation: a.id, p_body: a.body, p_kind: "message" }));
    });

    server.registerTool("add_note", {
      title: T("mcp.addNote.title"),
      description: T("mcp.addNote.description"),
      inputSchema: z.object({ id: z.string().uuid(), body: z.string().min(1).max(8000) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.note")) return denied("conversation.note");
      await convInWs(a.id, t.workspaceId);
      return json(await rpc("cmd_operator_send", { p_account: t.accountId, p_conversation: a.id, p_body: a.body, p_kind: "note" }));
    });

    server.registerTool("set_status", {
      title: T("mcp.setStatus.title"),
      description: T("mcp.setStatus.description"),
      inputSchema: z.object({ id: z.string().uuid(), status: z.enum(["open", "snoozed", "closed"]), snooze_until: z.string().optional() }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.status")) return denied("conversation.status");
      await convInWs(a.id, t.workspaceId);
      await rpc("cmd_set_status", { p_account: t.accountId, p_conversation: a.id, p_status: a.status, p_snooze_until: a.snooze_until ?? null });
      return json({ ok: true, status: a.status });
    });

    server.registerTool("assign", {
      title: T("mcp.assign.title"),
      description: T("mcp.assign.description"),
      inputSchema: z.object({ id: z.string().uuid(), account_id: z.string().uuid().optional(), email: z.string().optional() }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.assign")) return denied("conversation.assign");
      await convInWs(a.id, t.workspaceId);
      let assignee = a.account_id ?? null;
      if (!assignee && a.email) {
        const acc = must(await db().from("accounts").select("id").eq("email", a.email.toLowerCase()).maybeSingle()) as { id: string } | null;
        if (!acc) return { isError: true, content: [{ type: "text" as const, text: T("mcp.assign.memberNotFound") }] };
        assignee = acc.id;
      }
      await rpc("cmd_assign", { p_account: t.accountId, p_conversation: a.id, p_assignee: assignee });
      return json({ ok: true, assignee_account_id: assignee });
    });

    server.registerTool("search_contacts", {
      title: T("mcp.searchContacts.title"),
      description: T("mcp.searchContacts.description"),
      inputSchema: z.object({ query: z.string().min(2).max(100), limit: z.number().int().min(1).max(100).default(20) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("contact.read")) return denied("contact.read");
      const q = a.query.replace(/[%,()*]/g, " ").trim();
      const byName = must(await db().from("contacts").select("id").eq("workspace_id", t.workspaceId).is("merged_into", null).ilike("name", `%${q}%`).limit(a.limit)) as { id: string }[];
      const byIdent = t.keys.has("contact.pii.read")
        ? (must(await db().from("contact_identities").select("contact_id").eq("workspace_id", t.workspaceId).ilike("value", `%${q.toLowerCase()}%`).limit(a.limit)) as { contact_id: string }[]).map((r) => ({ id: r.contact_id }))
        : [];
      const ids = [...new Set([...byName, ...byIdent].map((r) => r.id))].slice(0, a.limit);
      if (!ids.length) return json([]);
      const rows = must(await db().from("contacts").select("id,name,external_id,last_seen_at,created_at").in("id", ids).is("merged_into", null)) as { id: string }[];
      const idents = await identitiesOf(ids, t.keys.has("contact.pii.read"));
      return json(rows.map((r) => ({ ...r, identities: idents.get(r.id) ?? [] })));
    });

    server.registerTool("get_contact", {
      title: T("mcp.getContact.title"),
      description: T("mcp.getContact.description"),
      inputSchema: z.object({ id: z.string().uuid() }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("contact.read")) return denied("contact.read");
      const c = must(await db().from("contacts").select("id,name,memo,external_id,merged_into,last_seen_at,created_at").eq("id", a.id).eq("workspace_id", t.workspaceId).maybeSingle()) as { id: string; merged_into: string | null } | null;
      if (!c) return { isError: true, content: [{ type: "text" as const, text: T("mcp.getContact.notFound") }] };
      const id = c.merged_into ?? c.id;
      const idents = await identitiesOf([id], t.keys.has("contact.pii.read"));
      const convs = t.keys.has("conversation.read.all")
        ? must(await db().from("conversations").select("id,status,last_message_at,last_message_preview,created_at").eq("contact_id", id).order("last_message_at", { ascending: false }))
        : [];
      return json({ contact: { ...c, identities: idents.get(id) ?? [] }, conversations: convs });
    });

    server.registerTool("list_events", {
      title: T("mcp.listEvents.title"),
      description: T("mcp.listEvents.description"),
      inputSchema: z.object({ type: z.string().optional(), limit: z.number().int().min(1).max(200).default(50) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("audit.read")) return denied("audit.read");
      let q = db().from("events").select("id,type,aggregate_type,aggregate_id,actor,payload,created_at").eq("workspace_id", t.workspaceId).order("id", { ascending: false }).limit(a.limit);
      if (a.type) q = q.eq("type", a.type);
      return json(must(await q));
    });
  },
  { serverInfo: { name: "quiry", version: "2.0.0" } },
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
