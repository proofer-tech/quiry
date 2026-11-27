import { timingSafeEqual } from "node:crypto";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import {
  getConversation, listConversations, markRead, replyAsOperator, searchContacts, setStatus,
} from "@/lib/service";

export const dynamic = "force-dynamic";

const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "list_conversations",
      {
        title: "문의 목록",
        description: "quiry 문의 대화 목록. 안 읽은 대화가 먼저, 그다음 최근 메시지 순. 새 문의 확인에 쓴다.",
        inputSchema: z.object({
          status: z.enum(["open", "closed", "all"]).default("open"),
          site: z.string().optional().describe("proofer, ax, blog, sism, hravengers, pofol, withcto"),
          unread_only: z.boolean().default(false),
          since: z.string().optional().describe("ISO 시각. 이 시각 뒤에 메시지가 있었던 대화만"),
          limit: z.number().int().min(1).max(200).default(50),
        }),
      },
      async ({ status, site, unread_only, since, limit }) => {
        const rows = await listConversations({ status, site, unreadOnly: unread_only, since, limit });
        return json(rows.map((r) => ({
          id: r.id, status: r.status, unread: r.unread, site: r.site, spot: r.spot, page_url: r.page_url,
          contact: r.contact, last_message_at: r.last_message_at, last_message: r.last_body, source: r.source,
        })));
      },
    );

    server.registerTool(
      "get_conversation",
      {
        title: "대화 보기",
        description: "대화 하나의 전체 메시지와 연락처. mark_read 를 true 로 주면 읽음 처리한다.",
        inputSchema: z.object({ id: z.string().uuid(), mark_read: z.boolean().default(false) }),
      },
      async ({ id, mark_read }) => {
        const r = await getConversation(id);
        if (mark_read) await markRead(id);
        return json({
          conversation: { ...r.conversation, public_token: undefined },
          contact: r.contact && { ...r.contact, visitor_token: undefined },
          messages: r.messages.map((m) => ({ sender: m.sender, body: m.body, created_at: m.created_at, emailed_at: m.emailed_at })),
        });
      },
    );

    server.registerTool(
      "reply",
      {
        title: "답장 보내기",
        description:
          "운영자로 고객에게 답장한다. 고객이 위젯을 닫았으면 고객 이메일로도 발송된다. 고객에게 나가는 메시지이므로 사람이 내용을 확인한 뒤에만 부른다.",
        inputSchema: z.object({ id: z.string().uuid(), body: z.string().min(1).max(8000) }),
      },
      async ({ id, body }) => {
        const r = await replyAsOperator(id, body, process.env.OPERATOR_EMAIL ?? "info@proofer.tech");
        return json({ ok: true, message_id: r.message.id, mailed: r.mailed });
      },
    );

    server.registerTool(
      "close_conversation",
      {
        title: "대화 종료",
        description: "대화를 종료 상태로 바꾼다. reopen 을 true 로 주면 다시 연다.",
        inputSchema: z.object({ id: z.string().uuid(), reopen: z.boolean().default(false) }),
      },
      async ({ id, reopen }) => {
        await setStatus(id, reopen ? "open" : "closed");
        return json({ ok: true, status: reopen ? "open" : "closed" });
      },
    );

    server.registerTool(
      "search_contacts",
      {
        title: "연락처 찾기",
        description: "이메일이나 이름 일부로 연락처를 찾는다.",
        inputSchema: z.object({ query: z.string().min(2), limit: z.number().int().min(1).max(100).default(20) }),
      },
      async ({ query, limit }) => json(await searchContacts(query, limit)),
    );
  },
  { serverInfo: { name: "quiry", version: "0.1.0" } },
);

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const authed = withMcpAuth(
  handler,
  (_req, token) => {
    const expected = process.env.MCP_TOKEN;
    if (!expected || !token || !same(token, expected)) return undefined;
    return { token, clientId: "quiry-operator", scopes: [] };
  },
  { required: true },
);

export { authed as GET, authed as POST, authed as DELETE };
