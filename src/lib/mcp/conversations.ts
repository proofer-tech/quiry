import "server-only";
import { z } from "zod";
import { db, must, rpc, readAll } from "../db";
import { identitiesOf as mcpIdentities } from "./contacts";
import { identitiesOf, labelOf, listConversations } from "../console-data";
import { parseInbox, type InboxQuery } from "../inbox-filter";
import { canSiteMcp, convScopeOf, setStatusMany, convForWrite, mcpCtx, convInScope, denied, err, json, notFound, requireAnyKey, T, tokOf, type Srv, type Tok } from "./guard";
import { signAttachmentUrl, signedUploadUrl, storeAttachments, storedAttachments } from "../attachment-storage";
import { ATTACHMENT_LIMITS, UploadError } from "../attachment-rules";
import type { Attachment } from "../attachments";
import { ReplyError, sendOperatorMessage } from "../reply";
import { broadcastTyping } from "../chat/server";
import { inboxToday, siteQuiet } from "../inbox-today";
import { widgetsOf } from "../console-data";
import { groupFormConversations } from "../form-group";
import { maskAnswers } from "../form-responses";

const READ = ["conversation.read.all", "conversation.read.assigned"];
const uploadErr = (e: unknown) => { if (e instanceof UploadError) return err(T(`mcp.attachment.${e.code}`)); throw e; };

// 입력 중 신호: 콘솔 useTyping 과 같은 규칙. 받는 쪽은 6초(TYPING_EXPIRE_MS) 동안 신호가 없으면 끄고, 켜는 신호는 3초(TYPING_EVERY_MS)에 한 번만 보낸다.
// ponytail: 간격은 서버 인스턴스 메모리로 센다. 인스턴스가 여럿이면 3초 안에 두 번 갈 수 있지만 받는 쪽 결과는 같다
const TYPING_EVERY_MS = 3000;
const typingAt = new Map<string, number>();
export async function sendTyping(t: Tok, conv: string, contactId: string, on: boolean) {
  const k = `${t.tokenId}:${conv}`, now = Date.now();
  if (on && now - (typingAt.get(k) ?? 0) < TYPING_EVERY_MS) return false;
  if (on) typingAt.set(k, now); else typingAt.delete(k);
  if (typingAt.size > 5000) typingAt.clear();
  await broadcastTyping([`contact:${contactId}`, `op:${t.workspaceId}`], { conversation_id: conv, who: "operator", account_id: t.accountId, on });
  return true;
}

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
      // 콘솔 받은 문의 상세 필터와 같은 조건(하나라도 주면 콘솔 목록과 같은 규칙으로 찾는다)
      statuses: z.array(z.enum(["open", "snoozed", "closed"])).optional().describe(T("mcp.listConversations.param.statuses")),
      reply: z.enum(["need", "done"]).optional().describe(T("mcp.listConversations.param.reply")),
      widgets: z.array(z.string()).optional().describe(T("mcp.listConversations.param.widgets")),
      assignee_ids: z.array(z.string()).optional().describe(T("mcp.listConversations.param.assigneeIds")),
      date_by: z.enum(["last_message", "started"]).default("last_message").describe(T("mcp.listConversations.param.dateBy")),
      until: z.string().optional().describe(T("mcp.listConversations.param.until")),
      has_attachment: z.boolean().optional(), has_ai_reply: z.boolean().optional(), has_note: z.boolean().optional(),
      imported: z.boolean().optional().describe(T("mcp.listConversations.param.imported")),
      search_in: z.array(z.enum(["message", "customer", "note", "attachment"])).optional().describe(T("mcp.listConversations.param.searchIn")),
      contact_id: z.string().uuid().optional().describe(T("mcp.listConversations.param.contactId")),
      started_via: z.enum(["chat", "faq", "form"]).optional().describe(T("mcp.listConversations.param.startedVia")),
      form_id: z.string().uuid().optional().describe(T("mcp.listConversations.param.formId")),
      grouped: z.boolean().default(false).describe(T("mcp.listConversations.param.grouped")),
    }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    const via = a.form_id ? "form" : a.started_via;
    if (via === "faq") return json([]); // ponytail: faq 로 시작했다는 기록이 DB 에 없다. 신호가 생기면 여기서 거른다
    if (a.statuses || a.reply || a.widgets || a.assignee_ids || a.until || a.has_attachment || a.has_ai_reply || a.has_note || a.imported || a.search_in || a.contact_id || via || a.grouped) {
      const c = await mcpCtx(t);
      const keys = a.widgets ?? (a.widget ? [a.widget] : []);
      const siteIds = keys.length ? (must(await db().from("widgets").select("id").eq("workspace_id", t.workspaceId).in("key", keys)) as { id: string }[]).map((w) => w.id) : [];
      if (keys.length && !siteIds.length) return json([]);
      const IN = { message: "m", customer: "c", note: "n", attachment: "a" } as const;
      const adv: InboxQuery = { ...parseInbox({}), q: a.q ?? "", in: a.search_in?.map((x) => IN[x]) ?? ["m", "c"], statuses: a.status !== "all" && !a.statuses ? [a.status] : (a.statuses ?? ["open", "snoozed", "closed"]),
        reply: a.reply ?? "", sites: siteIds, assignees: [...(a.assigned_to_me ? ["me"] : []), ...(a.unassigned ? ["none"] : []), ...(a.assignee_ids ?? [])],
        unread: a.unread_only, attach: !!a.has_attachment, ai: !!a.has_ai_reply, note: !!a.has_note, imported: !!a.imported };
      const col = a.date_by === "started" ? "created_at" : "last_message_at";
      const lo = a.since ? Date.parse(a.since) : 0, hi = a.until ? Date.parse(a.until) : Infinity;
      // 설문 대화 id: form_id 가 있는 대화(form_id 를 주면 그 설문만). chat 은 그 밖의 대화
      let formConv: Set<string> | null = null;
      if (via) {
        const fq = () => {
          const q = db().from("conversations").select("id").eq("workspace_id", t.workspaceId).not("form_id", "is", null);
          return a.form_id ? q.eq("form_id", a.form_id) : q;
        };
        formConv = new Set((await readAll<{ id: string }>(fq, ["id"])).map((x) => x.id));
      }
      const got = (await listConversations(c, { filter: "all", status: "open", adv, limit: Infinity, scanAll: true, contactId: a.contact_id }) as unknown as (Record<string, unknown> & { contact_label: string; locked: boolean })[])
        .filter((r) => !formConv || formConv.has(r.id as string) === (via === "form"))
        .filter((r) => { const x = Date.parse(String(r[col])); return x >= lo && x < hi; }).slice(0, a.limit);
      const list = got.map((r) => ({ id: r.id, locked: r.locked, status: r.status, widget_id: r.widget_id, contact_id: r.locked ? undefined : r.contact_id, assignee_account_id: r.assignee_account_id, last_message_at: r.last_message_at, last_message_preview: r.locked ? null : r.last_message_preview,
        last_message_sender: r.locked ? null : r.last_message_sender, operator_unread_count: r.operator_unread_count, source: r.source, started_via: via, form_id: a.form_id, created_at: r.created_at, contact: { name: r.locked ? T("limit.lockedName") : r.contact_label }, widget: { key: r.widget_key } }));
      if (!a.grouped) return json(list);
      // 콘솔 목록과 같은 묶는 규칙(검색 중이면 묶지 않는다). 묶음이 놓이는 탭은 listConversations 가 설문 상태로 정했다(보관 전이면 open, 보관이면 closed)
      const groups = (await groupFormConversations(c, got as never, !!a.q)).flatMap((g) => g.kind === "group" ? [{ form_id: g.form_id, form_title: g.form_title, count: g.count, unread: g.unread, latest_at: g.latest_at, conversation_ids: g.conversation_ids }] : []);
      return json({ conversations: list, form_groups: groups });
    }
    const scope = await convScopeOf(t);
    const build = () => {
    let q = scope.apply(db().from("conversations").select("id,status,widget_id,contact_id,assignee_account_id,last_message_at,last_message_preview,last_message_sender,operator_unread_count,source,created_at,form_id,started_at,locked_at, contact:contacts(name,locked_at), widget:widgets(key)"))
      .eq("workspace_id", t.workspaceId).order("operator_unread_count", { ascending: false }).order("last_message_at", { ascending: false });
    if (a.form_id) q = q.eq("form_id", a.form_id);
    else if (via === "form") q = q.not("form_id", "is", null);
    else if (via === "chat") q = q.is("form_id", null);
    if (a.assigned_to_me) q = q.eq("assignee_account_id", t.accountId);
    if (a.unassigned) q = q.is("assignee_account_id", null);
    if (a.status !== "all") q = q.eq("status", a.status);
    if (a.unread_only) q = q.gt("operator_unread_count", 0);
    if (a.since) q = q.gte("last_message_at", a.since);
    return q;
    };
    // q 는 이름과 미리보기를 여기서 거르므로 끝까지 읽는다(앞에서 자르면 옛 문의가 빠진다)
    let rows = (a.q ? await readAll(build, ["id"]) : must(await build().limit(a.limit))) as unknown as Record<string, unknown>[];
    if (a.widget) rows = rows.filter((r) => (r.widget as { key?: string } | null)?.key === a.widget);
    // 잠긴 고객: 화면과 같은 값만 내보낸다(이름은 "새 고객", 내용과 미리보기 없음). 검색은 숨긴 값으로 찾지 않는다
    const lockedRow = (r: Record<string, unknown>) => !!((r.contact as { locked_at?: string | null } | null)?.locked_at || r.locked_at);
    const mask = (r: Record<string, unknown>) => ({ id: r.id, locked: true, status: r.status, widget_id: r.widget_id, assignee_account_id: r.assignee_account_id, last_message_at: r.last_message_at, operator_unread_count: r.operator_unread_count, source: r.source, created_at: r.created_at, contact: { name: T("limit.lockedName") }, widget: r.widget, last_message_preview: null });
    if (a.q) {
      // 콘솔 inbox?q= 와 같은 규칙: 고객 표시 이름(이름, 없으면 식별자; PII 권한이 없으면 마스킹된 값)과 미리보기에서 대소문자 무시 부분 일치
      const c = await mcpCtx(t);
      const ids = await identitiesOf(c, [...new Set(rows.map((r) => r.contact_id as string))]);
      const needle = a.q.toLowerCase();
      rows = rows.filter((r) => !lockedRow(r) && labelOf((r.contact as { name: string | null } | null)?.name ?? null, ids.get(r.contact_id as string), c.locale).toLowerCase().includes(needle) || String(r.last_message_preview ?? "").toLowerCase().includes(needle)).slice(0, a.limit);
    }
    return json(rows.map((r) => (lockedRow(r) ? mask(r) : { ...r, started_via: r.form_id ? "form" : "chat", locked: false, contact: { name: (r.contact as { name: string | null } | null)?.name ?? null } })));
  });

  // 콘솔 받은 문의 오른쪽 칸(오늘 현황)과 같은 숫자. 조회만 하므로 이벤트는 없다
  server.registerTool("get_inbox_summary", {
    title: T("mcp.getInboxSummary.title"),
    description: T("mcp.getInboxSummary.description"),
    inputSchema: z.object({ site: z.string().optional().describe(T("mcp.getInboxSummary.param.site")) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    const c = await mcpCtx(t);
    const site = a.site ? (await widgetsOf(c)).find((w) => w.key === a.site) : null;
    if (a.site && !site) return notFound();
    const [d, quiet] = await Promise.all([inboxToday(c, site?.id ?? null), site ? siteQuiet(c, site.id) : null]);
    const min = (ms: number | null) => (ms === null ? null : Math.round(ms / 60000));
    const row = (r: (typeof d.waiting)[number]) => ({ conversation_id: r.id, contact: r.label, site: r.site, last_message_preview: r.preview, at: r.at, closed_by: r.by });
    return json({
      date: d.date, time_zone: d.tz, site: site?.key ?? null,
      new_today: d.newToday, new_yesterday: d.newYesterday, needs_reply: d.needReply, needs_reply_unassigned: d.needReplyUnassigned,
      avg_first_response_minutes: min(d.avgFirstMs), avg_first_response_yesterday_minutes: min(d.avgFirstYesterdayMs),
      longest_waiting: d.waiting.map((r) => ({ ...row(r), waiting_minutes: Math.floor((Date.now() - Date.parse(r.at)) / 60000) })),
      closed_today: d.done.map(row),
      // site 를 주면 콘솔 점검 단계(문의가 한 번도 없는 사이트)와 같은 상태
      ...(quiet ? { setup_check: { widget_seen_at: quiet.widgetSeenAt, intro_inherited: quiet.introInherited, theme_inherited: quiet.themeInherited } } : {}),
    });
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
    const msgs = must(await db().from("messages").select("id,sender_type,kind,body,attachments,created_at,sender_account_id,ai,via,sender_view,sender_token_name").eq("conversation_id", a.id).order("created_at"));
    const contact = must(await db().from("contacts").select("id,name,memo,external_id,last_seen_at,created_at").eq("id", c.contact_id as string).single());
    const ids = await mcpIdentities([c.contact_id as string], t.keys.has("contact.pii.read"));
    if (a.mark_read) await rpc("cmd_operator_read", { p_account: t.accountId, p_conversation: a.id });
    // 첨부 읽기 주소(10분): 콘솔 attachment-url 과 같은 권한. 삭제 예약 중이면 내보내기 권한, 아니면 그 문의 사이트의 답장(메모는 메모) 권한
    const w = await mcpCtx(t);
    const canOpen = w.workspace.deleted_at
      ? (() => { const x = t.keys.has("workspace.export"); return { message: x, note: x }; })()
      : { message: await canSiteMcp(t, "conversation.reply", c.widget_id as string | null), note: await canSiteMcp(t, "conversation.note", c.widget_id as string | null) };
    const withUrls = await Promise.all((msgs as { kind: string; attachments: Attachment[] | null; sender_view: { name?: string } | null }[]).map(async (m) => ({
      ...m,
      sender_view: m.sender_view?.name ? { name: m.sender_view.name } : null, // 고객에게 보인 이름만(사진 주소는 내보내지 않는다)
      attachments: await Promise.all((m.attachments ?? []).map(async (x) => (x.type === "image" || x.type === "file") && canOpen[m.kind === "note" ? "note" : "message"] ? { ...x, url: await signAttachmentUrl(x.path) } : x)),
    })));
    // 설문으로 시작한 대화: 첫 메시지에 설문 첨부(설문 id, 답 전체). 응답 보기 권한이 있어야 하고, 연락처 질문 답은 contact.pii.read 가 없으면 가린다
    const formId = (c.form_id as string | null | undefined) ?? null;
    let form: Record<string, unknown> | null = null;
    if (formId && (await canSiteMcp(t, "form.response.read", c.widget_id as string | null))) {
      const [fr, qs, rs] = await Promise.all([
        db().from("forms").select("id,title").eq("id", formId).eq("workspace_id", t.workspaceId).maybeSingle(),
        db().from("form_questions").select("key,label,kind").eq("form_id", formId).order("position"),
        db().from("form_responses").select("answers,contact_verified,submitted_at").eq("form_id", formId).eq("conversation_id", a.id).eq("draft", false).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      const f = must(fr) as { id: string; title: string } | null, questions = must(qs) as { key: string; label: string; kind: string }[], r = must(rs) as { answers: Record<string, unknown>; contact_verified: boolean; submitted_at: string } | null;
      if (f) form = { form_id: f.id, title: f.title, submitted_at: r?.submitted_at ?? null, contact_verified: r?.contact_verified ?? null, answers: questions.map((q) => ({ key: q.key, label: q.label, value: maskAnswers(r?.answers ?? null, questions, t.keys.has("contact.pii.read"))[q.key] ?? null })) };
    }
    return json({ conversation: { ...c, raw: undefined, started_via: formId ? "form" : "chat" }, contact: { ...(contact as unknown as Record<string, unknown>), identities: ids.get(c.contact_id as string) ?? [] }, messages: withUrls.map((m, i) => (i === 0 && form ? { ...m, form } : m)) });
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

  // reply: ai 는 생략할 수 없다(AI 가 쓴 글이면 true, 사람이 쓴 글을 대신 보내면 false). add_note 는 고객에게 안 보이므로 ai 가 없다.
  const common = {
    id: z.string().uuid(), body: z.string().max(8000).default(""),
    attachments: z.array(z.object({ path: z.string().max(400), name: z.string().max(200).optional() })).max(ATTACHMENT_LIMITS.maxPerMessage).default([]).describe(T("mcp.reply.param.attachments")),
  };
  for (const [name, key, kind] of [["reply", "conversation.reply", "message"], ["add_note", "conversation.note", "note"]] as const) {
    server.registerTool(name, {
      title: T(name === "reply" ? "mcp.reply.title" : "mcp.addNote.title"),
      description: T(name === "reply" ? "mcp.reply.description" : "mcp.addNote.description"),
      inputSchema: z.object(name === "reply" ? { ...common, ai: z.boolean().describe(T("mcp.reply.param.ai")) } : common),
    }, async (a, ctx) => {
      const t = tokOf(ctx);
      if (!t.keys.has(key)) return denied(key);
      const r = await convForWrite(t, a.id, key);
      if (r.res) return r.res;
      let files: Attachment[] = [];
      if (a.attachments.length) { try { files = await storedAttachments(t.workspaceId, a.id, a.attachments); } catch (e) { return uploadErr(e); } }
      let sent;
      try {
        sent = await sendOperatorMessage({ workspaceId: t.workspaceId, conversationId: a.id, widgetId: r.conv.widget_id as string | null, accountId: t.accountId, text: a.body, attachments: files, kind, ai: "ai" in a ? a.ai : false, via: "mcp", locale: "en", token: { id: t.apiTokenId, name: t.apiTokenName } });
      } catch (e) { if (e instanceof ReplyError) return err(`empty_body: ${T("common.sendEmpty")}`); throw e; }
      if (kind === "message") await sendTyping(t, a.id, r.conv.contact_id as string, false); // 답장을 보내면 입력 중을 끈다
      return json(sent);
    });
  }

  // 첨부 올리기: data_base64 를 주면 바로 저장하고, 없으면 서명 업로드 주소를 준다(셸이 있는 클라이언트는 curl 로 올린다). 둘 다 path 를 돌려주고
  // reply/add_note 의 attachments 로 넘기면 그때 콘솔 upload 와 같은 규칙(5개, 10MB, 형식)으로 확인한다
  server.registerTool("upload_attachment", {
    title: T("mcp.upload_attachment.title"), description: T("mcp.upload_attachment.description"),
    inputSchema: z.object({
      conversation_id: z.string().uuid(), kind: z.enum(["message", "note"]).default("message"), name: z.string().min(1).max(200),
      data_base64: z.string().max(Math.ceil(ATTACHMENT_LIMITS.maxBytes / 3) * 4 + 4).optional(),
    }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const key = a.kind === "note" ? "conversation.note" : "conversation.reply";
    if (!t.keys.has(key)) return denied(key);
    const r = await convForWrite(t, a.conversation_id, key);
    if (r.res) return r.res;
    if (!a.data_base64) return json({ ...(await signedUploadUrl(t.workspaceId, a.conversation_id, a.name)), method: "PUT", expires_in_sec: 7200 });
    try {
      const [x] = await storeAttachments(t.workspaceId, a.conversation_id, [new File([Buffer.from(a.data_base64, "base64")], a.name)]);
      return json({ path: (x as { path: string }).path, name: (x as { name: string }).name });
    } catch (e) { return uploadErr(e); }
  });

  server.registerTool("set_typing", {
    title: T("mcp.set_typing.title"), description: T("mcp.set_typing.description"),
    inputSchema: z.object({ conversation_id: z.string().uuid(), on: z.boolean() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    if (!t.keys.has("conversation.reply")) return denied("conversation.reply");
    const r = await convForWrite(t, a.conversation_id, "conversation.reply");
    if (r.res) return r.res;
    return json({ ok: true, sent: await sendTyping(t, a.conversation_id, r.conv.contact_id as string, a.on) });
  });

  server.registerTool("set_status", {
    title: T("mcp.setStatus.title"),
    description: T("mcp.setStatus.description"),
    inputSchema: z.object({ id: z.string().uuid().optional(), conversation_ids: z.array(z.string().uuid()).min(1).max(100).optional().describe(T("mcp.setStatus.param.conversationIds")), status: z.enum(["open", "snoozed", "closed"]), snooze_until: z.string().optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    if (!t.keys.has("conversation.status")) return denied("conversation.status");
    const set = async (id: string) => rpc("cmd_set_status", { p_account: t.accountId, p_conversation: id, p_status: a.status, p_snooze_until: a.snooze_until ?? null });
    if (a.conversation_ids) return json({ ok: true, status: a.status, ...(await setStatusMany(t, a.conversation_ids, (id) => set(id))) });
    if (!a.id) return err("id or conversation_ids is required");
    const r = await convForWrite(t, a.id, "conversation.status");
    if (r.res) return r.res;
    await set(a.id);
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
