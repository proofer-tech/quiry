import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import { db, must, rpc } from "@/lib/db";
import { maskIdentity } from "@/lib/identity";
import { sha256 } from "@/lib/settings";

export const dynamic = "force-dynamic";

// MCP v2: 워크스페이스 API 토큰(api_tokens)으로 인증. 도구마다 토큰의 권한 키로 검사하고,
// 토큰을 만든 계정이 지금도 그 권한을 가진 경우만 허용한다(권한이 줄면 토큰도 같이 준다).
type Tok = { tokenId: string; workspaceId: string; accountId: string; keys: Set<string> };

async function lookup(token: string): Promise<Tok | null> {
  const t = must(await db().from("api_tokens").select("id,workspace_id,permission_keys,created_by,revoked_at")
    .eq("token_hash", sha256(token)).maybeSingle()) as { id: string; workspace_id: string; permission_keys: string[]; created_by: string | null; revoked_at: string | null } | null;
  if (!t || t.revoked_at || !t.created_by) return null;
  const raw = await rpc<unknown[]>("account_permissions", { p_account: t.created_by, p_ws: t.workspace_id });
  const held = new Set(raw.map((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions)));
  await db().from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", t.id);
  return { tokenId: t.id, workspaceId: t.workspace_id, accountId: t.created_by, keys: new Set(t.permission_keys.filter((k) => held.has(k))) };
}

const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });
const denied = (k: string) => ({ isError: true, content: [{ type: "text" as const, text: `이 토큰에 ${k} 권한이 없습니다` }] });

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
      title: "문의 목록",
      description: "대화 목록. 운영자가 안 읽은 메시지가 있는 대화를 먼저, 그다음 최근 메시지 순.",
      inputSchema: z.object({
        status: z.enum(["open", "snoozed", "closed", "all"]).default("open"),
        widget: z.string().optional().describe("위젯 키(proofer, ax, blog, sism, hravengers, pofol, withcto)"),
        unread_only: z.boolean().default(false),
        since: z.string().optional().describe("ISO 시각. 이 뒤에 메시지가 있었던 대화만"),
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
      title: "대화 보기",
      description: "대화 하나의 전체 메시지(내부 메모 포함)와 고객. mark_read 가 true 면 토큰 소유자 기준으로 읽음 처리.",
      inputSchema: z.object({ id: z.string().uuid(), mark_read: z.boolean().default(false) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.read.all")) return denied("conversation.read.all");
      const c = await convInWs(a.id, t.workspaceId);
      const msgs = must(await db().from("messages").select("id,sender_type,kind,body,created_at,sender_account_id").eq("conversation_id", a.id).order("created_at"));
      const contact = must(await db().from("contacts").select("id,name,memo,external_id,last_seen_at,created_at").eq("id", c.contact_id as string).single());
      const ids = await identitiesOf([c.contact_id as string], t.keys.has("contact.pii.read"));
      if (a.mark_read) await rpc("cmd_operator_read", { p_account: t.accountId, p_conversation: a.id });
      return json({ conversation: { ...c, raw: undefined }, contact: { ...(contact as unknown as Record<string, unknown>), identities: ids.get(c.contact_id as string) ?? [] }, messages: msgs });
    });

    server.registerTool("reply", {
      title: "답장 보내기",
      description: "고객에게 답장한다. 고객에게 발송되므로 사람이 내용을 확인한 뒤에만 부른다. 고객이 화면을 보고 있지 않으면 디바운스 뒤 고객 연락처로 알림이 간다.",
      inputSchema: z.object({ id: z.string().uuid(), body: z.string().min(1).max(8000) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.reply")) return denied("conversation.reply");
      await convInWs(a.id, t.workspaceId);
      return json(await rpc("cmd_operator_send", { p_account: t.accountId, p_conversation: a.id, p_body: a.body, p_kind: "message" }));
    });

    server.registerTool("add_note", {
      title: "내부 메모",
      description: "고객에게 보이지 않는 내부 메모를 남긴다.",
      inputSchema: z.object({ id: z.string().uuid(), body: z.string().min(1).max(8000) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.note")) return denied("conversation.note");
      await convInWs(a.id, t.workspaceId);
      return json(await rpc("cmd_operator_send", { p_account: t.accountId, p_conversation: a.id, p_body: a.body, p_kind: "note" }));
    });

    server.registerTool("set_status", {
      title: "대화 상태",
      description: "open(다시 열기), snoozed(보류, snooze_until 필요), closed(종료).",
      inputSchema: z.object({ id: z.string().uuid(), status: z.enum(["open", "snoozed", "closed"]), snooze_until: z.string().optional() }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.status")) return denied("conversation.status");
      await convInWs(a.id, t.workspaceId);
      await rpc("cmd_set_status", { p_account: t.accountId, p_conversation: a.id, p_status: a.status, p_snooze_until: a.snooze_until ?? null });
      return json({ ok: true, status: a.status });
    });

    server.registerTool("assign", {
      title: "담당자 지정",
      description: "담당자를 구성원 계정 id 또는 이메일로 지정. 둘 다 없으면 담당자를 비운다.",
      inputSchema: z.object({ id: z.string().uuid(), account_id: z.string().uuid().optional(), email: z.string().optional() }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("conversation.assign")) return denied("conversation.assign");
      await convInWs(a.id, t.workspaceId);
      let assignee = a.account_id ?? null;
      if (!assignee && a.email) {
        const acc = must(await db().from("accounts").select("id").eq("email", a.email.toLowerCase()).maybeSingle()) as { id: string } | null;
        if (!acc) return { isError: true, content: [{ type: "text" as const, text: "그 이메일의 구성원이 없습니다" }] };
        assignee = acc.id;
      }
      await rpc("cmd_assign", { p_account: t.accountId, p_conversation: a.id, p_assignee: assignee });
      return json({ ok: true, assignee_account_id: assignee });
    });

    server.registerTool("search_contacts", {
      title: "고객 찾기",
      description: "이름, 이메일, 휴대폰 일부로 고객을 찾는다. 연락처 원문은 contact.pii.read 권한이 있을 때만 보인다.",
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
      title: "고객 보기",
      description: "고객 한 명과 그 고객의 모든 대화(최근순).",
      inputSchema: z.object({ id: z.string().uuid() }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has("contact.read")) return denied("contact.read");
      const c = must(await db().from("contacts").select("id,name,memo,external_id,merged_into,last_seen_at,created_at").eq("id", a.id).eq("workspace_id", t.workspaceId).maybeSingle()) as { id: string; merged_into: string | null } | null;
      if (!c) return { isError: true, content: [{ type: "text" as const, text: "고객이 없습니다" }] };
      const id = c.merged_into ?? c.id;
      const idents = await identitiesOf([id], t.keys.has("contact.pii.read"));
      const convs = t.keys.has("conversation.read.all")
        ? must(await db().from("conversations").select("id,status,last_message_at,last_message_preview,created_at").eq("contact_id", id).order("last_message_at", { ascending: false }))
        : [];
      return json({ contact: { ...c, identities: idents.get(id) ?? [] }, conversations: convs });
    });

    server.registerTool("list_events", {
      title: "이벤트 기록",
      description: "워크스페이스 이벤트 기록(최근순). type 으로 거를 수 있다.",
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
    return { token, clientId: `api_token:${tok.tokenId}`, scopes: [...tok.keys], extra: { tok } };
  },
  { required: true },
);

export { authed as GET, authed as POST, authed as DELETE };
