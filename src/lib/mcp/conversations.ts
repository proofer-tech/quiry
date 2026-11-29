import "server-only";
import { z } from "zod";
import { db, must, rpc } from "../db";
import { identitiesOf } from "./contacts";
import { convScopeOf, convForWrite, convInScope, denied, json, notFound, requireAnyKey, T, tokOf, type Srv } from "./guard";

const READ = ["conversation.read.all", "conversation.read.assigned"];

// 문의 6개 도구. 보기는 콘솔 convScope(사이트 범위, read.assigned 면 내 담당만), 쓰기는 그 문의의 사이트에서 키를 판정한다.
export function registerConversations(server: Srv) {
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
    const no = requireAnyKey(t, READ);
    if (no) return no;
    let q = (await convScopeOf(t)).apply(db().from("conversations").select("id,status,widget_id,contact_id,assignee_account_id,last_message_at,last_message_preview,last_message_sender,operator_unread_count,source,created_at, contact:contacts(name), widget:widgets(key)"))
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
    const no = requireAnyKey(t, READ);
    if (no) return no;
    const c = await convInScope(t, a.id);
    if (!c) return notFound();
    const msgs = must(await db().from("messages").select("id,sender_type,kind,body,attachments,created_at,sender_account_id").eq("conversation_id", a.id).order("created_at"));
    const contact = must(await db().from("contacts").select("id,name,memo,external_id,last_seen_at,created_at").eq("id", c.contact_id as string).single());
    const ids = await identitiesOf([c.contact_id as string], t.keys.has("contact.pii.read"));
    if (a.mark_read) await rpc("cmd_operator_read", { p_account: t.accountId, p_conversation: a.id });
    return json({ conversation: { ...c, raw: undefined }, contact: { ...(contact as unknown as Record<string, unknown>), identities: ids.get(c.contact_id as string) ?? [] }, messages: msgs });
  });

  for (const [name, key, kind] of [["reply", "conversation.reply", "message"], ["add_note", "conversation.note", "note"]] as const) {
    server.registerTool(name, {
      title: T(name === "reply" ? "mcp.reply.title" : "mcp.addNote.title"),
      description: T(name === "reply" ? "mcp.reply.description" : "mcp.addNote.description"),
      inputSchema: z.object({ id: z.string().uuid(), body: z.string().min(1).max(8000) }),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has(key)) return denied(key);
      const r = await convForWrite(t, a.id, key);
      if (r.res) return r.res;
      return json(await rpc("cmd_operator_send", { p_account: t.accountId, p_conversation: a.id, p_body: a.body, p_kind: kind }));
    });
  }

  server.registerTool("set_status", {
    title: T("mcp.setStatus.title"),
    description: T("mcp.setStatus.description"),
    inputSchema: z.object({ id: z.string().uuid(), status: z.enum(["open", "snoozed", "closed"]), snooze_until: z.string().optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    if (!t.keys.has("conversation.status")) return denied("conversation.status");
    const r = await convForWrite(t, a.id, "conversation.status");
    if (r.res) return r.res;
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
    const r = await convForWrite(t, a.id, "conversation.assign");
    if (r.res) return r.res;
    let assignee = a.account_id ?? null;
    if (!assignee && a.email) {
      const acc = must(await db().from("accounts").select("id").eq("email", a.email.toLowerCase()).maybeSingle()) as { id: string } | null;
      if (!acc) return notFound(T("mcp.assign.memberNotFound"));
      assignee = acc.id;
    }
    await rpc("cmd_assign", { p_account: t.accountId, p_conversation: a.id, p_assignee: assignee });
    return json({ ok: true, assignee_account_id: assignee });
  });
}
