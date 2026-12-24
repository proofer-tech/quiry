import { tagFieldSnapshot } from "@/lib/lead";
import { assertCan, assertCanSite, Forbidden, requireAccount } from "@/lib/console-auth";
import { authGuard, AuthUnavailable } from "@/lib/auth-user";
import { contactCard, contactScope, convScope, isLocked } from "@/lib/console-data";
import { broadcastTyping, keyOf, savedByKey, tagKey } from "@/lib/chat/server";
import { db, must, rpc } from "@/lib/db";
import { planLimit } from "@/lib/plan-table";
import { siteOp } from "@/lib/site-ops";
import { formOp } from "@/lib/form-ops";
import { sendDomainOp } from "@/lib/send-domain-ops";
import { formShortLinkOp } from "@/lib/form-short-link";
import { openResponseConversation, responseOpenedOp } from "@/lib/form-responses";
import { sendOperatorMessage } from "@/lib/reply";
import { attachmentSummary, type Attachment } from "@/lib/attachments";
import { clientAttachments } from "@/lib/attachment-storage";
import { UploadError } from "@/lib/attachment-rules";
import { readBody, signForConversation, storeAttachments } from "@/lib/attachment-storage";
import { logProcessing } from "@/lib/processing-log";
import { applyTags, setFieldValues } from "@/lib/lead";
import { editContact } from "@/lib/lead";
import { mergeContactsCore } from "@/lib/lead";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";

type Body = Record<string, unknown>;
const str = (v: unknown, max = 8000) => (typeof v === "string" ? v.slice(0, max) : null);
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);

// 콘솔 쓰기. 모두 requireAccount 뒤 권한을 보고 명령 함수(cmd_*)를 불러 이벤트가 함께 남는다.
async function POST_(req: Request, { params }: { params: Promise<{ ws: string; op: string }> }) {
  try {
    const { ws, op } = await params;
    const ctx = await requireAccount(ws, undefined, { allowLocked: op === "attachment-url", allowOverLimit: op === "attachment-url" });
    const { b, files } = await readBody(req);
    const conv = uuid(b.conversation_id);
    let convSite: string | null = null;

    // 대화를 다루는 요청은 그 대화를 볼 수 있어야 한다
    if (conv) {
      // 사이트 범위와 담당 범위를 같이 건다. 범위 밖이면 없는 대화와 같게 404
      const c = must(await (await convScope(ctx)).apply(db().from("conversations").select("id,widget_id,contact_id,locked_at")).eq("id", conv).eq("workspace_id", ctx.workspace.id).maybeSingle());
      if (!c) return Response.json({ error: "not_found" }, { status: 404 });
      // Free 한도로 잠긴 고객의 대화는 열람과 응대를 서버에서 막는다(읽기, 답장, 배정, 상태, 첨부)
      if (await isLocked((c as { contact_id: string }).contact_id)) return Response.json({ error: "locked" }, { status: 403 });
      // 크레딧이 모자라 받아만 둔 대화: 화면이 충전 안내를 띄우도록 다른 코드로 돌려준다(충전이나 월 지급으로 풀린다)
      if ((c as { locked_at: string | null }).locked_at) return Response.json({ error: "credit_locked" }, { status: 403 });
      convSite = (c as { widget_id: string | null }).widget_id;
    }
    // 문의를 바꾸는 권한(답장, 메모, 담당, 상태)도 그 문의의 사이트 범위에서 판정한다
    const canConv = (key: string) => assertCanSite(ctx, key, convSite);

    // 사이트 설정(site-*, widget-faq): 워크스페이스와 사이트 범위를 모두 확인한다
    const site = await siteOp(ctx, op, b);
    if (site) return Response.json(site.body, { status: site.status });

    // 위쪽 표시 아이콘: multipart 로 온 파일 하나를 form-header 가 읽는 모양으로 넘긴다
    if (op === "form-header" && files[0]) { const f = files[0]; b.header_icon = { type: f.type, size: f.size, bytes: async () => Buffer.from(await f.arrayBuffer()) }; }
    const fm = await formOp(ctx, op, b);
    if (fm) return Response.json(fm.body, { status: fm.status });

    const sd = await sendDomainOp(ctx, op, b);
    if (sd) return Response.json(sd.body, { status: sd.status });

    // 설문 공유 창의 짧은 링크(quiry link): 없으면 만든다
    if (op === "form-short-link") {
      const id = uuid(b.form_id);
      if (!id) return Response.json({ error: "bad_request" }, { status: 400 });
      const r = await formShortLinkOp(ctx, id);
      return Response.json(r.body, { status: r.status });
    }
    if (op === "form-response-opened") {
      const id = uuid(b.response_id);
      if (!id) return Response.json({ error: "bad_request" }, { status: 400 });
      const r = await responseOpenedOp(ctx, id);
      return Response.json(r.body, { status: r.status });
    }
    if (op === "form-response-open") {
      const id = uuid(b.response_id);
      if (!id) return Response.json({ error: "bad_request" }, { status: 400 });
      const r = await openResponseConversation(ctx, id);
      return Response.json(r.body, { status: r.status });
    }

    switch (op) {
      // 첨부 올리기와 읽기 주소: 대화 범위(위에서 확인)와 답장 권한이 있는 멤버만
      case "upload":
      case "attachment-url":
        if (!conv) break;
        // 삭제 예약 중에는 내보내기 권한으로 원본 받기만 연다(올리기는 막는다)
        if (op === "attachment-url" && (ctx.workspace.deleted_at || ctx.workspace.locked_at)) assertCan(ctx, "workspace.export");
        else await canConv(b.kind === "note" ? "conversation.note" : "conversation.reply");
        if (op === "upload") {
          // 첨부 저장 공간 한도(Free 1GB). 다 찼으면 올리지 않고 글은 그대로 보낼 수 있다(화면이 안내한다). 한도 없는 플랜은 null 이다
          const cap = planLimit(ctx.workspace, "attach_gb");
          if (cap !== null && Number(await rpc<number>("attach_bytes", { p_ws: ctx.workspace.id }).catch(() => 0)) >= cap * 1024 ** 3) return Response.json({ error: "attach_full" }, { status: 413 });
          return Response.json({ attachments: await storeAttachments(ctx.workspace.id, conv, files) });
        }
        return Response.json({ url: await signForConversation(ctx.workspace.id, conv, b.path, b.thumb === true || b.thumb === "1") });
      case "send": {
        const kind = b.kind === "note" ? "note" : "message";
        await canConv(kind === "note" ? "conversation.note" : "conversation.reply");
        // 첨부만 보내면 body 는 첨부 요약 평문이다(목록, 이메일, 알림, 웹훅, MCP 가 body 를 그대로 쓴다)
        const files = clientAttachments(b.attachments, ctx.workspace.id);
        const text = str(b.body)?.trim() ?? "";
        const body = text || (files ? attachmentSummary(files, ctx.locale) : "");
        if (!conv || !body || !files) return Response.json({ error: "bad_request" }, { status: 400 });
        const ckey = keyOf(b.client_key);
        const dup = ckey ? await savedByKey(ckey, { conversation: conv }) : null;
        if (dup) return Response.json({ conversation_id: conv, message_id: dup.id });
        const sent = await sendOperatorMessage({ workspaceId: ctx.workspace.id, conversationId: conv, widgetId: convSite, accountId: ctx.account.id, text, attachments: files, kind, via: "console", locale: ctx.locale });
        if (ckey) await tagKey(sent.message_id, ckey);
        return Response.json(sent);
      }
      // 입력 중 신호: 고객 답장 탭에서만. 내부 메모는 고객에게도 다른 멤버에게도 보내지 않는다
      case "typing": {
        if (!conv || b.kind === "note") return Response.json({ ok: true });
        await canConv("conversation.reply");
        const cc = must(await db().from("conversations").select("contact_id").eq("id", conv).maybeSingle()) as { contact_id: string } | null;
        if (cc) await broadcastTyping([`contact:${cc.contact_id}`, `op:${ctx.workspace.id}`], { conversation_id: conv, who: "operator", account_id: ctx.account.id, on: b.on === true });
        return Response.json({ ok: true });
      }
      case "read":
        if (!conv) break;
        await rpc("cmd_operator_read", { p_account: ctx.account.id, p_conversation: conv });
        return Response.json({ ok: true });
      case "assign":
        await canConv("conversation.assign");
        if (!conv) break;
        await rpc("cmd_assign", { p_account: ctx.account.id, p_conversation: conv, p_assignee: uuid(b.assignee) });
        return Response.json({ ok: true });
      case "status": {
        await canConv("conversation.status");
        const status = String(b.status);
        if (!conv || !["open", "snoozed", "closed"].includes(status)) break;
        const until = status === "snoozed" && typeof b.until === "string" ? new Date(b.until).toISOString() : null;
        await rpc("cmd_set_status", { p_account: ctx.account.id, p_conversation: conv, p_status: status, p_snooze_until: until });
        return Response.json({ ok: true });
      }
      case "presence":
        // 대화를 보고 있다는 신호(20초마다). notify 소비자가 읽는다. 이벤트 아님
        if (!conv) break;
        await db().from("operator_presence").upsert({ account_id: ctx.account.id, conversation_id: conv, workspace_id: ctx.workspace.id, last_seen_at: new Date().toISOString() }, { onConflict: "account_id,conversation_id" });
        return Response.json({ ok: true });
      case "presence-leave":
        if (!conv) break;
        await db().from("operator_presence").delete().eq("account_id", ctx.account.id).eq("conversation_id", conv);
        return Response.json({ ok: true });
      case "contact-edit": {
        assertCan(ctx, "contact.edit");
        const id = uuid(b.contact_id);
        if (!id) break;
        const cs = await contactScope(ctx);
        if (cs && !cs.has(id)) return Response.json({ error: "not_found" }, { status: 404 });
        if (await isLocked(id)) return Response.json({ error: "locked" }, { status: 403 });
        const r = await editContact(ctx.workspace.id, id, {
          ...("name" in b ? { name: str(b.name, 100) } : {}), ...("memo" in b ? { memo: str(b.memo, 4000) } : {}),
          // 이메일, 휴대폰은 연락처 열람 권한까지 있어야 고친다
          ...(("email" in b || "phone" in b) ? (assertCan(ctx, "contact.pii.read"), { ...("email" in b ? { email: str(b.email, 200) } : {}), ...("phone" in b ? { phone: str(b.phone, 40) } : {}) }) : {}),
        });
        if ("error" in r) return Response.json({ error: r.error }, { status: r.error === "not_found" ? 404 : 400 });
        await rpc("emit_event", { p_ws: ctx.workspace.id, p_type: "contact.updated", p_agg_type: "contact", p_agg_id: id,
          p_actor: { type: "operator", id: ctx.account.id }, p_payload: { contact_id: id, changed: r.fields, ...(await tagFieldSnapshot(ctx.workspace.id, id)), visibility: "internal" } });
        await logProcessing(ctx, "contact.edit", { type: "contact", id }, { fields: r.fields });
        return Response.json({ ok: true });
      }
      // 고객 태그 달기와 빼기, 추가 필드 값 쓰기: 권한(contact.edit), 사이트 범위, 잠금 판정과 이벤트는 cmd_* 가 한다
      case "contact-tags": case "contact-fields": {
        assertCan(ctx, "contact.edit");
        // contact-tags 는 contact_ids(여러 명, 고객 목록에서 고른 것) 또는 contact_id(한 명)를 받는다
        const ids = op === "contact-tags" && Array.isArray(b.contact_ids) ? b.contact_ids.flatMap((x) => { const u = uuid(x); return u ? [u] : []; }).slice(0, 500) : [];
        const id = ids.length ? ids[0] : uuid(b.contact_id);
        if (!id) break;
        if (!ids.length) ids.push(id);
        const cs = await contactScope(ctx);
        if (cs && ids.some((x) => !cs.has(x))) return Response.json({ error: "not_found" }, { status: 404 });
        try {
          if (op === "contact-tags") {
            const add = Array.isArray(b.add) ? b.add.flatMap((x) => (typeof x === "string" ? [x.slice(0, 40)] : [])).slice(0, 20) : [];
            const remove = Array.isArray(b.remove) ? b.remove.flatMap((x) => { const u = uuid(x); return u ? [u] : []; }).slice(0, 20) : [];
            await applyTags(ctx.account.id, ctx.workspace.id, ids, { add, remove });
          } else {
            const raw = b.values && typeof b.values === "object" && !Array.isArray(b.values) ? (b.values as Body) : null;
            if (!raw) break;
            const values: Record<string, string | null> = {};
            for (const [k, v] of Object.entries(raw)) if (uuid(k)) values[k] = typeof v === "string" ? v.slice(0, 500) : null;
            await setFieldValues(ctx.account.id, ctx.workspace.id, id, values);
          }
        } catch (e) {
          const m = (e as Error).message ?? "";
          if (m === "not_found" || m === "out_of_scope") return Response.json({ error: "not_found" }, { status: 404 });
          if (m === "locked") return Response.json({ error: "locked" }, { status: 403 });
          if (m.startsWith("invalid_value:")) return Response.json({ error: m }, { status: 400 });
          if (m === "invalid_name") return Response.json({ error: "bad_request" }, { status: 400 });
          throw e;
        }
        return Response.json({ ok: true });
      }
      // 고객 요약 카드: 고객 상세를 볼 수 있는 멤버만(고객 상세와 같은 범위)
      case "contact-card": {
        assertCan(ctx, "contact.read");
        const id = uuid(b.id);
        const card = id ? await contactCard(ctx, id) : null;
        return card ? Response.json(card) : Response.json({ error: "not_found" }, { status: 404 });
      }
      case "merge": {
        assertCan(ctx, "contact.merge");
        const from = uuid(b.from), into = uuid(b.into);
        if (!from || !into || from === into) break;
        const cs = await contactScope(ctx);
        if (cs && !(cs.has(from) && cs.has(into))) return Response.json({ error: "not_found" }, { status: 404 });
        const m = await mergeContactsCore(ctx.workspace.id, ctx.account.id, from, into);
        if (!m) return Response.json({ error: "not_found" }, { status: 404 });
        await logProcessing(ctx, "contact.merge", { type: "contact", id: m.into }, { from: m.from });
        return Response.json({ ok: true, into: m.into });
      }
    }
    return Response.json({ error: "bad_request" }, { status: 400 });
  } catch (e) {
    if (e instanceof UploadError) return Response.json({ error: e.code }, { status: e.status });
    if (e instanceof AuthUnavailable) throw e; // authGuard 가 503 으로
    if (e instanceof Forbidden) return Response.json({ error: e.message }, { status: 403 });
    const msg = (e as Error).message ?? "";
    if (msg.startsWith("forbidden:")) return Response.json({ error: msg }, { status: 403 });
    if (msg === "NEXT_REDIRECT" || (e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) return Response.json({ error: "unauthorized" }, { status: 401 });
    const code = (e as { code?: string }).code ?? "unknown";
    console.error("console op failed", { op: (await params).op, code, msg });
    return Response.json({ error: "server_error", code }, { status: 500 });
  }
}

// 인증 서버 오류는 401 이 아닌 503
export const POST = logged("console", authGuard(POST_), (req) => /\/(presence|presence-leave|typing|read)$/.test(new URL(req.url).pathname));
