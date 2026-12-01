import "server-only";
import { z } from "zod";
import { db, must, rpc } from "../db";
import { identitiesOf as mcpIdentities } from "./contacts";
import { identitiesOf, labelOf } from "../console-data";
import { convScopeOf, convForWrite, mcpCtx, convInScope, denied, json, notFound, requireAnyKey, T, tokOf, type Srv } from "./guard";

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
      assigned_to_me: z.boolean().default(false).describe(T("mcp.listConversations.param.assignedToMe")),
      unassigned: z.boolean().default(false).describe(T("mcp.listConversations.param.unassigned")),
      q: z.string().max(200).optional().describe(T("mcp.listConversations.param.q")),
      since: z.string().optional().describe(T("mcp.listConversations.param.since")),
      limit: z.number().int().min(1).max(200).default(50),
    }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    let q = (await convScopeOf(t)).apply(db().from("conversations").select("id,status,widget_id,contact_id,assignee_account_id,last_message_at,last_message_preview,last_message_sender,operator_unread_count,source,created_at, contact:contacts(name,locked_at), widget:widgets(key)"))
      .eq("workspace_id", t.workspaceId).order("operator_unread_count", { ascending: false }).order("last_message_at", { ascending: false }).limit(a.q ? 200 : a.limit);
    if (a.assigned_to_me) q = q.eq("assignee_account_id", t.accountId);
    if (a.unassigned) q = q.is("assignee_account_id", null);
    if (a.status !== "all") q = q.eq("status", a.status);
    if (a.unread_only) q = q.gt("operator_unread_count", 0);
    if (a.since) q = q.gte("last_message_at", a.since);
    let rows = must(await q) as unknown as Record<string, unknown>[];
    if (a.widget) rows = rows.filter((r) => (r.widget as { key?: string } | null)?.key === a.widget);
    // 잠긴 고객: 화면과 같은 값만 내보낸다(이름은 "새 고객", 내용과 미리보기 없음). 검색은 숨긴 값으로 찾지 않는다
    const lockedRow = (r: Record<string, unknown>) => !!(r.contact as { locked_at?: string | null } | null)?.locked_at;
    const mask = (r: Record<string, unknown>) => ({ id: r.id, locked: true, status: r.status, widget_id: r.widget_id, assignee_account_id: r.assignee_account_id, last_message_at: r.last_message_at, operator_unread_count: r.operator_unread_count, source: r.source, created_at: r.created_at, contact: { name: T("limit.lockedName") }, widget: r.widget, last_message_preview: null });
    if (a.q) {
      // 콘솔 inbox?q= 와 같은 규칙: 고객 표시 이름(이름, 없으면 식별자; PII 권한이 없으면 마스킹된 값)과 미리보기에서 대소문자 무시 부분 일치
      const c = await mcpCtx(t);
      const ids = await identitiesOf(c, [...new Set(rows.map((r) => r.contact_id as string))]);
      const needle = a.q.toLowerCase();
      rows = rows.filter((r) => !lockedRow(r) && labelOf((r.contact as { name: string | null } | null)?.name ?? null, ids.get(r.contact_id as string), c.locale).toLowerCase().includes(needle) || String(r.last_message_preview ?? "").toLowerCase().includes(needle)).slice(0, a.limit);
    }
    return json(rows.map((r) => (lockedRow(r) ? mask(r) : { ...r, locked: false, contact: { name: (r.contact as { name: string | null } | null)?.name ?? null } })));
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
    const ids = await mcpIdentities([c.contact_id as string], t.keys.has("contact.pii.read"));
    if (a.mark_read) await rpc("cmd_operator_read", { p_account: t.accountId, p_conversation: a.id });
    return json({ conversation: { ...c, raw: undefined }, contact: { ...(contact as unknown as Record<string, unknown>), identities: ids.get(c.contact_id as string) ?? [] }, messages: msgs });
  });

  server.registerTool("mark_conversation_read", {
    title: T("mcp.markRead.title"),
    description: T("mcp.markRead.description"),
    inputSchema: z.object({ id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    if (!(await convInScope(t, a.id, "id"))) return notFound();
    await rpc("cmd_operator_read", { p_account: t.accountId, p_conversation: a.id });
    return json({ ok: true });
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
