import { assertCan, assertCanSite, Forbidden, requireAccount } from "@/lib/console-auth";
import { contactScope, convScope } from "@/lib/console-data";
import { db, must, rpc } from "@/lib/db";
import { siteOp } from "@/lib/site-ops";
import { logProcessing } from "@/lib/processing-log";

export const dynamic = "force-dynamic";

type Body = Record<string, unknown>;
const str = (v: unknown, max = 8000) => (typeof v === "string" ? v.slice(0, max) : null);
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);

// 콘솔 쓰기. 모두 requireAccount 뒤 권한을 보고 명령 함수(cmd_*)를 불러 이벤트가 함께 남는다.
export async function POST(req: Request, { params }: { params: Promise<{ ws: string; op: string }> }) {
  try {
    const { ws, op } = await params;
    const ctx = await requireAccount(ws);
    const b = ((await req.json().catch(() => ({}))) ?? {}) as Body;
    const conv = uuid(b.conversation_id);
    let convSite: string | null = null;

    // 대화를 다루는 요청은 그 대화를 볼 수 있어야 한다
    if (conv) {
      // 사이트 범위와 담당 범위를 같이 건다. 범위 밖이면 없는 대화와 같게 404
      const c = must(await (await convScope(ctx)).apply(db().from("conversations").select("id,widget_id")).eq("id", conv).eq("workspace_id", ctx.workspace.id).maybeSingle());
      if (!c) return Response.json({ error: "not_found" }, { status: 404 });
      convSite = (c as { widget_id: string | null }).widget_id;
    }
    // 문의를 바꾸는 권한(답장, 메모, 담당, 상태)도 그 문의의 사이트 범위에서 판정한다
    const canConv = (key: string) => assertCanSite(ctx, key, convSite);

    // 사이트 설정(site-*, widget-faq): 워크스페이스와 사이트 범위를 모두 확인한다
    const site = await siteOp(ctx, op, b);
    if (site) return Response.json(site.body, { status: site.status });

    switch (op) {
      case "send": {
        const kind = b.kind === "note" ? "note" : "message";
        await canConv(kind === "note" ? "conversation.note" : "conversation.reply");
        const body = str(b.body)?.trim();
        if (!conv || !body) return Response.json({ error: "bad_request" }, { status: 400 });
        return Response.json(await rpc("cmd_operator_send", { p_account: ctx.account.id, p_conversation: conv, p_body: body, p_kind: kind }));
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
        const patch: Record<string, string | null> = {};
        if ("name" in b) patch.name = str(b.name, 100)?.trim() || null;
        if ("memo" in b) patch.memo = str(b.memo, 4000) || null;
        must(await db().from("contacts").update(patch).eq("id", id).eq("workspace_id", ctx.workspace.id).select("id").single());
        await rpc("emit_event", { p_ws: ctx.workspace.id, p_type: "contact.updated", p_agg_type: "contact", p_agg_id: id,
          p_actor: { type: "operator", id: ctx.account.id }, p_payload: { contact_id: id, fields: Object.keys(patch), visibility: "internal" } });
        await logProcessing(ctx, "contact.edit", { type: "contact", id }, { fields: Object.keys(patch) });
        return Response.json({ ok: true });
      }
      case "merge": {
        assertCan(ctx, "contact.merge");
        const from = uuid(b.from), into = uuid(b.into);
        if (!from || !into || from === into) break;
        const cs = await contactScope(ctx);
        if (cs && !(cs.has(from) && cs.has(into))) return Response.json({ error: "not_found" }, { status: 404 });
        const both = must(await db().from("contacts").select("id").eq("workspace_id", ctx.workspace.id).in("id", [from, into])) as unknown[];
        if (both.length !== 2) return Response.json({ error: "not_found" }, { status: 404 });
        // 함수가 인증된 이메일을 옮길 때 상대의 미인증 같은 이메일과 부딪힌다(contact_identities_verified_uq). 그 방향이면 뒤집어 합친다.
        const ids = must(await db().from("contact_identities").select("contact_id,kind,value,verified_at").in("contact_id", [from, into])) as { contact_id: string; kind: string; value: string; verified_at: string | null }[];
        const clash = ids.some((a) => a.contact_id === from && a.verified_at && ids.some((o) => o.contact_id === into && !o.verified_at && o.kind === a.kind && o.value === a.value));
        const [src, dst] = clash ? [into, from] : [from, into];
        await rpc("cmd_merge_contacts", { p_account: ctx.account.id, p_from: src, p_into: dst });
        await logProcessing(ctx, "contact.merge", { type: "contact", id: dst }, { from: src });
        return Response.json({ ok: true, into: dst });
      }
    }
    return Response.json({ error: "bad_request" }, { status: 400 });
  } catch (e) {
    if (e instanceof Forbidden) return Response.json({ error: e.message }, { status: 403 });
    const msg = (e as Error).message ?? "";
    if (msg.startsWith("forbidden:")) return Response.json({ error: msg }, { status: 403 });
    if (msg === "NEXT_REDIRECT" || (e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) return Response.json({ error: "unauthorized" }, { status: 401 });
    const code = (e as { code?: string }).code ?? "unknown";
    console.error("console op failed", { op: (await params).op, code, msg });
    return Response.json({ error: "server_error", code }, { status: 500 });
  }
}
