import "server-only";
import { z } from "zod";
import { cancelSend, confirmSend, createSend, getSend, listSends, reportOf, sendTest, updateSend, SendError, type SendActor, type SendRow } from "../send-data";
import { addDomain, checkDomain, domainErrorStatus, listDomains, removeDomain } from "../send-domains";
import { err, json, mcpCtx, notFound, T, tokOf, requireKey, requireAnyKey, type Srv, type Tok } from "./guard";

// quiry 센드 도구(콘솔 send.quiry.me 와 같은 기능): 발송 목록, 만들기, 고치기, 테스트 발송, 예약과 지금 보내기, 예약 취소, 결과 조회.
// 읽기는 send.read, 만들기와 테스트는 send.write, 보내기와 예약과 취소는 send.deliver. 범위는 토큰의 워크스페이스(send-data 가 workspace_id 로 묶는다).
// 메일은 받는 사람을 보낼 때마다 고른다(audience). 메일 받기를 끈 고객과 반송된 주소는 자동으로 빠진다. 센드를 끈 워크스페이스는 보내기와 테스트가 거절된다.
const actor = (t: Tok): SendActor => ({ type: "token", id: t.tokenId, via: "mcp" });
const RUN = z.object({ text: z.string().max(8000).optional(), b: z.boolean().optional(), i: z.boolean().optional(), href: z.string().max(2000).optional(), v: z.boolean().optional() });
// p, h1, h2, quote 는 runs, ul, ol 은 items(글 조각 배열의 배열), img 는 url 과 alt(필수), btn 은 label 과 https url, sp 는 size(16, 32, 48). heading, text, image, button, divider 는 1단계의 옛 이름이다
const BLOCKS = z.array(z.object({
  type: z.enum(["p", "h1", "h2", "quote", "ul", "ol", "img", "btn", "hr", "sp", "heading", "text", "image", "button", "divider"]),
  runs: z.array(RUN).optional(), items: z.array(z.array(RUN)).optional(), size: z.number().optional(),
  text: z.string().optional(), url: z.string().optional(), label: z.string().optional(), alt: z.string().optional(),
})).max(100);
const AUDIENCE = z.object({
  mode: z.enum(["contacts", "file", "manual"]).optional(), tag_ids: z.array(z.string().uuid()).max(50).optional(), has_email: z.boolean().optional(),
  // 조건(항목 안에서는 하나라도, 항목끼리는 모두): site, tag, field 의 id, contact(email, phone), mail(on, off, bounced), seen(today, 7d, 30d), src(widget, channeltalk, import). out 과 add 는 직접 뺀 고객과 더한 고객 id
  cond: z.object({ site: z.array(z.string()).optional(), tag: z.array(z.string()).optional(), contact: z.array(z.string()).optional(), mail: z.array(z.string()).optional(), seen: z.string().optional(), src: z.array(z.string()).optional(), field: z.record(z.string(), z.string()).optional() }).optional(),
  out: z.array(z.string().uuid()).max(5000).optional(), add: z.array(z.string().uuid()).max(5000).optional(),
  emails: z.array(z.object({ email: z.string().max(254), name: z.string().max(100).optional() })).max(5000).optional(),
});
const out = (s: SendRow) => ({
  id: s.id, status: s.status, subject: s.subject, preheader: s.preheader, blocks: s.blocks, audience: s.audience, scheduled_at: s.scheduled_at, sent_at: s.sent_at,
  recipient_count: s.recipient_count, excluded: s.excluded, created_at: s.created_at, updated_at: s.updated_at,
});
const fail = (e: unknown) => {
  if (e instanceof SendError) return err(JSON.stringify({ error: `send_${e.code}`, ...(e.checks.length ? { missing: e.checks } : {}) }));
  throw e;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export function registerSend(server: Srv) {
  const reg = (name: string, shape: z.ZodRawShape, cb: (a: any, ctx: unknown) => unknown) =>
    server.registerTool(name, { title: T(`mcp.${name}.title`), description: T(`mcp.${name}.description`), inputSchema: z.object(shape) } as never, cb as never);

  reg("list_sends", { status: z.enum(["all", "scheduled", "sent", "draft"]).optional() }, async (a: { status?: "all" | "scheduled" | "sent" | "draft" }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, ["send.read", "send.write", "send.deliver"]);
    if (no) return no;
    const rows = await listSends(t.workspaceId, a.status ?? "all");
    return json(rows.map((r) => ({ ...out(r), delivered: r.sent, opened: r.opened, clicked: r.clicked, replied: r.replied })));
  });

  reg("create_send", { subject: z.string().max(200).optional(), blocks: BLOCKS.optional(), audience: AUDIENCE.optional(), preheader: z.string().max(200).optional() },
    async (a: { subject?: string; blocks?: unknown; audience?: unknown; preheader?: string }, ctx: unknown) => {
      const t = tokOf(ctx);
      const no = requireKey(t, "send.write");
      if (no) return no;
      try {
        let s = await createSend(t.workspaceId, actor(t), { subject: a.subject, blocks: a.blocks });
        if (a.audience !== undefined || a.preheader !== undefined) s = await updateSend(t.workspaceId, s.id, { audience: a.audience, preheader: a.preheader });
        return json(out(s));
      } catch (e) { return fail(e); }
    });

  reg("update_send", { send_id: z.string().uuid(), subject: z.string().max(200).optional(), preheader: z.string().max(200).optional(), blocks: BLOCKS.optional(), audience: AUDIENCE.optional() },
    async (a: { send_id: string; subject?: string; preheader?: string; blocks?: unknown; audience?: unknown }, ctx: unknown) => {
      const t = tokOf(ctx);
      const no = requireKey(t, "send.write");
      if (no) return no;
      if (!(await getSend(t.workspaceId, a.send_id))) return notFound(T("mcp.send.notFound"));
      try { const { send_id, ...patch } = a; return json(out(await updateSend(t.workspaceId, send_id, patch))); } catch (e) { return fail(e); }
    });

  reg("send_test", { send_id: z.string().uuid(), to: z.array(z.string().max(254)).min(1).max(5) }, async (a: { send_id: string; to: string[] }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "send.write");
    if (no) return no;
    if (!(await getSend(t.workspaceId, a.send_id))) return notFound(T("mcp.send.notFound"));
    try { return json({ sent: await sendTest(t.workspaceId, a.send_id, a.to, "en") }); } catch (e) { return fail(e); }
  });

  reg("schedule_send", { send_id: z.string().uuid(), at: z.string().datetime({ offset: true }).optional() }, async (a: { send_id: string; at?: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "send.deliver");
    if (no) return no;
    if (!(await getSend(t.workspaceId, a.send_id))) return notFound(T("mcp.send.notFound"));
    try {
      const r = await confirmSend(t.workspaceId, actor(t), a.send_id, a.at ? new Date(a.at) : null, undefined, await mcpCtx(t));
      return json({ send_id: a.send_id, recipient_count: r.recipient_count, scheduled_at: r.scheduled_at, excluded: r.excluded });
    } catch (e) { return fail(e); }
  });

  reg("cancel_send", { send_id: z.string().uuid() }, async (a: { send_id: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "send.deliver");
    if (no) return no;
    if (!(await getSend(t.workspaceId, a.send_id))) return notFound(T("mcp.send.notFound"));
    try { await cancelSend(t.workspaceId, actor(t), a.send_id); return json({ ok: true }); } catch (e) { return fail(e); }
  });

  reg("get_send_report", { send_id: z.string().uuid() }, async (a: { send_id: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, ["send.read", "send.write", "send.deliver"]);
    if (no) return no;
    const r = await reportOf(t.workspaceId, a.send_id);
    if (!r) return notFound(T("mcp.send.notFound"));
    return json({ send: out(r.send), delivered: r.sent, bounced: r.bounced, failed: r.failed, opened: r.opened, clicked: r.clicked, replied: r.replied, unsubscribed: r.unsub, links: r.links, replies: r.replies });
  });

  // 보내는 도메인: 목록과 DNS 레코드, 추가, 확인, 삭제. 읽기는 send.read, 나머지는 send.write.
  const domainTool = (name: string, shape: z.ZodRawShape, keys: string[], run: (t: Tok, domain: string) => Promise<unknown>) =>
    reg(name, shape, async (a: { domain?: string }, ctx: unknown) => {
      const t = tokOf(ctx);
      const no = requireAnyKey(t, keys);
      if (no) return no;
      try { return json(await run(t, (a.domain ?? "").slice(0, 300))); } catch (e) {
        const k = domainErrorStatus(e);
        if (k) return err(JSON.stringify({ error: k.code }));
        throw e;
      }
    });
  const dactor = (t: Tok) => ({ type: "token", id: t.tokenId, via: "mcp" });
  domainTool("list_send_domains", {}, ["send.read", "send.write", "send.deliver"], async (t) => ({ domains: await listDomains(t.workspaceId) }));
  domainTool("add_send_domain", { domain: z.string().max(300) }, ["send.write"], async (t, d) => ({ domain: await addDomain(t.workspaceId, d, dactor(t)) }));
  domainTool("check_send_domain", { domain: z.string().max(300) }, ["send.write"], async (t, d) => ({ domain: await checkDomain(t.workspaceId, d.trim().toLowerCase(), dactor(t)) }));
  domainTool("remove_send_domain", { domain: z.string().max(300) }, ["send.write"], async (t, d) => { await removeDomain(t.workspaceId, d.trim().toLowerCase(), dactor(t)); return { ok: true }; });
}
