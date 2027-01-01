import "server-only";
import { z } from "zod";
import { cancelSend, confirmSend, createSend, getSend, listSends, loadSendWs, reportOf, saveSender, sendTest, updateSend, SendError, type SendActor, type SendFilter, type SendListItem, type SendRow } from "../send-data";
import { isHex, type Sender } from "../send-blocks";
import { domainOut } from "../send-domain-dns";
import { type DomainRow, addDomain, checkDomain, domainErrorStatus, listDomains, removeDomain } from "../send-domains";
import { createSender, listSenders, updateSender, SenderError, type SenderInput, type SenderRow } from "../send-senders";
import { auditMcp, err, json, mcpCtx, notFound, T, tokOf, requireKey, requireAnyKey, type Srv, type Tok } from "./guard";

// quiry 센드 도구(콘솔 send.quiry.me 와 같은 기능): 발송 목록, 만들기, 고치기, 테스트 발송, 예약과 지금 보내기, 예약 취소, 결과 조회.
// 읽기는 send.read, 만들기와 테스트는 send.write, 보내기와 예약과 취소는 send.deliver. 범위는 토큰의 워크스페이스(send-data 가 workspace_id 로 묶는다).
// 메일은 받는 사람을 보낼 때마다 고른다(audience). 메일 받기를 끈 고객과 반송된 주소는 자동으로 빠진다. 센드를 끈 워크스페이스는 보내기와 테스트가 거절된다.
const actor = (t: Tok): SendActor => ({ type: "token", id: t.tokenId, via: "mcp" });
const RUN = z.object({ text: z.string().max(8000).optional(), b: z.boolean().optional(), i: z.boolean().optional(), href: z.string().max(2000).optional(), v: z.boolean().optional() });
// p, h1, h2, quote 는 runs, ul, ol 은 items(글 조각 배열의 배열), img 는 url 과 alt(필수), btn 은 label 과 https url 과 선택 color(#RRGGBB, 형식이 틀리면 버린다), sp 는 size(16, 32, 48). heading, text, image, button, divider 는 1단계의 옛 이름이다
const BLOCKS = z.array(z.object({
  type: z.enum(["p", "h1", "h2", "quote", "ul", "ol", "img", "btn", "hr", "sp", "heading", "text", "image", "button", "divider"]),
  runs: z.array(RUN).optional(), items: z.array(z.array(RUN)).optional(), size: z.number().optional(),
  text: z.string().optional(), url: z.string().optional(), label: z.string().optional(), alt: z.string().optional(), color: z.string().max(20).optional(),
})).max(100);
const AUDIENCE = z.object({
  mode: z.enum(["contacts", "file", "manual"]).optional(), tag_ids: z.array(z.string().uuid()).max(50).optional(), has_email: z.boolean().optional(),
  // 조건(항목 안에서는 하나라도, 항목끼리는 모두): site, tag, field 의 id, contact(email, phone), mail(on, off, bounced), seen(today, 7d, 30d), src(widget, channeltalk, import). pick 은 받는 사람으로 체크한 고객 id(있으면 이 사람들만 받는다). 옛 형식 out 과 add 는 직접 뺀 고객과 더한 고객 id
  cond: z.object({ site: z.array(z.string()).optional(), tag: z.array(z.string()).optional(), contact: z.array(z.string()).optional(), mail: z.array(z.string()).optional(), seen: z.string().optional(), src: z.array(z.string()).optional(), field: z.record(z.string(), z.string()).optional() }).optional(),
  pick: z.array(z.string().uuid()).max(20000).optional(), out: z.array(z.string().uuid()).max(5000).optional(), add: z.array(z.string().uuid()).max(5000).optional(),
  emails: z.array(z.object({ email: z.string().max(254), name: z.string().max(100).optional() })).max(5000).optional(),
});
const out = (s: SendRow) => ({
  id: s.id, status: s.status, subject: s.subject, preheader: s.preheader, blocks: s.blocks, audience: s.audience, scheduled_at: s.scheduled_at, sent_at: s.sent_at,
  recipient_count: s.recipient_count, excluded: s.excluded, created_at: s.created_at, updated_at: s.updated_at,
});
// 가져온 발송은 실제 열람 기록이 없어 가져온 수치를 따로 돌려준다
const MCP_LIST = 200;
const importedOf = (s: SendRow) => ({ imported: true, imported_recipients: s.imported_recipients, imported_open_rate: s.imported_open_rate, imported_click_rate: s.imported_click_rate });
const listRow = (r: SendListItem) => (r.import_id
  ? { ...out(r), ...importedOf(r) }
  : { ...out(r), delivered: r.sent, opened: r.opened, clicked: r.clicked, replied: r.replied });
const cursorOf = (c: { at: string; id: string }) => Buffer.from(`${c.at}|${c.id}`).toString("base64url");
function parseCursor(v: string) {
  const [at, id] = Buffer.from(v, "base64url").toString().split("|");
  if (!at || Number.isNaN(Date.parse(at)) || !z.string().uuid().safeParse(id).success) throw new SendError("invalid");
  return { at, id };
}
const fail = (e: unknown) => {
  if (e instanceof SendError && e.code === "credit_short") return err(JSON.stringify({ error: "credit_exhausted" })); // API, MCP 로 크레딧이 드는 행동: 호출은 받고 오류 코드로 돌려준다
  if (e instanceof SendError) return err(JSON.stringify({ error: `send_${e.code}`, ...(e.checks.length ? { missing: e.checks } : {}) }));
  throw e;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export function registerSend(server: Srv) {
  const reg = (name: string, shape: z.ZodRawShape, cb: (a: any, ctx: unknown) => unknown) =>
    server.registerTool(name, { title: T(`mcp.${name}.title`), description: T(`mcp.${name}.description`), inputSchema: z.object(shape) } as never, cb as never);

  reg("list_sends", { status: z.enum(["all", "scheduled", "sent", "draft"]).optional(), imported: z.boolean().optional(), cursor: z.string().max(200).optional() }, async (a: { status?: SendFilter; imported?: boolean; cursor?: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, ["send.read", "send.write", "send.deliver"]);
    if (no) return no;
    try {
      const r = await listSends(t.workspaceId, { filter: a.status, imported: a.imported, before: a.cursor ? parseCursor(a.cursor) : undefined, limit: MCP_LIST });
      const res = json(r.lines.flatMap((x) => (x.send ? [listRow(x.send)] : [])));
      // 더 있을 때만 둘째 조각으로 이어 읽기 값을 준다(첫 조각의 모양은 그대로)
      if (r.next) res.content.push(...json({ next_cursor: cursorOf(r.next) }).content);
      return res;
    } catch (e) { return fail(e); }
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

  reg("send_test", { send_id: z.string().uuid(), to: z.array(z.string().max(254)).min(1) }, async (a: { send_id: string; to: string[] }, ctx: unknown) => {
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
    const s = await getSend(t.workspaceId, a.send_id);
    if (!s) return notFound(T("mcp.send.notFound"));
    const noTerm = s.group_kind ? requireKey(t, "term.write") : null; // 약관 고지는 거는 권한도 있어야 거둔다
    if (noTerm) return noTerm;
    try { await cancelSend(t.workspaceId, actor(t), a.send_id); return json({ ok: true }); } catch (e) { return fail(e); }
  });

  reg("get_send_report", { send_id: z.string().uuid() }, async (a: { send_id: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, ["send.read", "send.write", "send.deliver"]);
    if (no) return no;
    const r = await reportOf(t.workspaceId, a.send_id);
    if (!r) return notFound(T("mcp.send.notFound"));
    if (r.imported) return json({ send: out(r.send), ...importedOf(r.send) });
    return json({ send: out(r.send), delivered: r.sent, bounced: r.bounced, failed: r.failed, opened: r.opened, clicked: r.clicked, replied: r.replied, unsubscribed: r.unsub, links: r.links, replies: r.replies });
  });

  // 센드 설정(콘솔 센드 설정 > 보내는 사람과 같은 send_sender): 보내는 이름, 답장 주소, 기본 버튼 색, 사업자 정보, 수신 거부 문구. 읽기는 send.read, 쓰기는 send.write
  const senderOut = (s: Sender) => ({ from_name: s.from_name ?? "", reply_to: s.reply_to ?? "", btn_color: s.btn_color || null, company: s.company ?? "", address: s.address ?? "", contact: s.contact ?? "", unsub_text: s.unsub_text ?? "" });
  reg("get_send_settings", {}, async (_a: unknown, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, ["send.read", "send.write", "send.deliver"]);
    if (no) return no;
    return json(senderOut((await loadSendWs(t.workspaceId)).sender));
  });
  reg("update_send_settings", {
    btn_color: z.string().max(20).nullable().optional(), from_name: z.string().max(60).optional(), reply_to: z.string().max(120).optional(),
    company: z.string().max(100).optional(), address: z.string().max(200).optional(), contact: z.string().max(100).optional(), unsub_text: z.string().max(200).optional(),
  }, async (a: Record<string, string | null | undefined>, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "send.write");
    if (no) return no;
    const input = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v ?? ""])) as Record<string, string>;
    // 기본 버튼 색은 #RRGGBB 이거나 비우기(null, "")만 받는다. 틀린 값으로 저장된 색을 지우지 않게 거절한다
    if ("btn_color" in input && input.btn_color !== "" && !isHex(input.btn_color)) return err(JSON.stringify({ error: "invalid_btn_color" }));
    if (!Object.keys(input).length) return err(T("mcp.error.invalid"));
    const s = await saveSender(t.workspaceId, input as Sender);
    await auditMcp(t, "workspace.settings_updated", "workspace", t.workspaceId, { keys: ["send_sender"] });
    return json(senderOut(s));
  });

  // 보내는 사람(콘솔 SendSenders 와 같은 send_senders): 이름, 주소, 사이트, 답장 주소와 회사 정보. 읽기는 send.read, 만들기와 고치기는 send.write. 삭제 도구는 두지 않는다
  const senderRow = ({ workspace_id: _w, ...s }: SenderRow) => s;
  const SENDER = {
    name: z.string().max(60), local_part: z.string().max(64), domain_id: z.string().uuid(), sites: z.array(z.string().uuid()).min(1).max(100),
    reply_to: z.string().max(254).nullable().optional(), company: z.string().max(100).nullable().optional(),
    footer_address: z.string().max(200).nullable().optional(), contact: z.string().max(100).nullable().optional(),
  };
  // 콘솔 saveSenderCard 와 같다: 첫 보내는 사람의 이름은 옛 from_name 에도 써서 옛 값을 읽는 발송 경로가 같은 이름을 쓴다
  const saveRow = async (t: Tok, save: () => Promise<SenderRow>) => {
    try {
      const s = await save();
      if ((await listSenders(t.workspaceId))[0]?.id === s.id) await saveSender(t.workspaceId, { from_name: s.name });
      await auditMcp(t, "workspace.settings_updated", "workspace", t.workspaceId, { keys: ["send_sender"], sender_id: s.id });
      return json(senderRow(s));
    } catch (e) {
      if (e instanceof SenderError) return err(JSON.stringify({ error: e.message }));
      throw e;
    }
  };
  reg("list_senders", {}, async (_a: unknown, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, ["send.read", "send.write", "send.deliver"]);
    if (no) return no;
    return json({ senders: (await listSenders(t.workspaceId)).map(senderRow) });
  });
  reg("create_sender", SENDER, async (a: SenderInput, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "send.write");
    if (no) return no;
    return saveRow(t, () => createSender(t.workspaceId, a));
  });
  // 준 칸만 바꾼다. updateSender 는 이름, 주소, 도메인, 사이트를 모두 받으므로 빠진 값은 지금 값으로 채운다
  reg("update_sender", { sender_id: z.string().uuid(), ...SENDER, name: SENDER.name.optional(), local_part: SENDER.local_part.optional(), domain_id: SENDER.domain_id.optional(), sites: SENDER.sites.optional() },
    async ({ sender_id, ...patch }: Partial<SenderInput> & { sender_id: string }, ctx: unknown) => {
      const t = tokOf(ctx);
      const no = requireKey(t, "send.write");
      if (no) return no;
      return saveRow(t, async () => {
        const cur = (await listSenders(t.workspaceId)).find((s) => s.id === sender_id);
        if (!cur) throw new SenderError("not_found");
        const { name, local_part, domain_id, sites } = cur;
        return updateSender(t.workspaceId, sender_id, { name, local_part, domain_id, sites, ...patch });
      });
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
  // 레코드마다 status(success, failed, pending, dmarc 는 null)와 도메인의 txt_state, dkim_state, reason 을 붙인다. 화면 칩과 같은 규칙이다(send-domain-dns.ts).
  const withRec = (d: DomainRow) => domainOut(d);
  domainTool("list_send_domains", {}, ["send.read", "send.write", "send.deliver"], async (t) => ({ domains: (await listDomains(t.workspaceId)).map(withRec) }));
  domainTool("add_send_domain", { domain: z.string().max(300) }, ["send.write"], async (t, d) => ({ domain: withRec(await addDomain(t.workspaceId, d, dactor(t))) }));
  domainTool("check_send_domain", { domain: z.string().max(300) }, ["send.write"], async (t, d) => ({ domain: withRec(await checkDomain(t.workspaceId, d.trim().toLowerCase(), dactor(t))) }));
  domainTool("remove_send_domain", { domain: z.string().max(300) }, ["send.write"], async (t, d) => { await removeDomain(t.workspaceId, d.trim().toLowerCase(), dactor(t)); return { ok: true }; });
}
