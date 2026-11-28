import { assertCan, Forbidden, requireAccount } from "@/lib/console-auth";
import { canReadAll } from "@/lib/console-data";
import { db, must, rpc } from "@/lib/db";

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

    // 대화를 다루는 요청은 그 대화를 볼 수 있어야 한다
    if (conv) {
      const c = must(await db().from("conversations").select("workspace_id,assignee_account_id").eq("id", conv).maybeSingle()) as { workspace_id: string; assignee_account_id: string | null } | null;
      if (!c || c.workspace_id !== ctx.workspace.id) return Response.json({ error: "not_found" }, { status: 404 });
      if (!canReadAll(ctx) && !(ctx.can("conversation.read.assigned") && c.assignee_account_id === ctx.account.id)) throw new Forbidden("conversation.read.all");
    }

    switch (op) {
      case "send": {
        const kind = b.kind === "note" ? "note" : "message";
        assertCan(ctx, kind === "note" ? "conversation.note" : "conversation.reply");
        const body = str(b.body)?.trim();
        if (!conv || !body) return Response.json({ error: "bad_request" }, { status: 400 });
        return Response.json(await rpc("cmd_operator_send", { p_account: ctx.account.id, p_conversation: conv, p_body: body, p_kind: kind }));
      }
      case "read":
        if (!conv) break;
        await rpc("cmd_operator_read", { p_account: ctx.account.id, p_conversation: conv });
        return Response.json({ ok: true });
      case "assign":
        assertCan(ctx, "conversation.assign");
        if (!conv) break;
        await rpc("cmd_assign", { p_account: ctx.account.id, p_conversation: conv, p_assignee: uuid(b.assignee) });
        return Response.json({ ok: true });
      case "status": {
        assertCan(ctx, "conversation.status");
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
        const patch: Record<string, string | null> = {};
        if ("name" in b) patch.name = str(b.name, 100)?.trim() || null;
        if ("memo" in b) patch.memo = str(b.memo, 4000) || null;
        must(await db().from("contacts").update(patch).eq("id", id).eq("workspace_id", ctx.workspace.id).select("id").single());
        await rpc("emit_event", { p_ws: ctx.workspace.id, p_type: "contact.updated", p_agg_type: "contact", p_agg_id: id,
          p_actor: { type: "operator", id: ctx.account.id }, p_payload: { contact_id: id, fields: Object.keys(patch), visibility: "internal" } });
        return Response.json({ ok: true });
      }
      case "merge": {
        assertCan(ctx, "contact.merge");
        const from = uuid(b.from), into = uuid(b.into);
        if (!from || !into || from === into) break;
        const both = must(await db().from("contacts").select("id").eq("workspace_id", ctx.workspace.id).in("id", [from, into])) as unknown[];
        if (both.length !== 2) return Response.json({ error: "not_found" }, { status: 404 });
        await rpc("cmd_merge_contacts", { p_account: ctx.account.id, p_from: from, p_into: into });
        return Response.json({ ok: true, into });
      }
    }
    return Response.json({ error: "bad_request" }, { status: 400 });
  } catch (e) {
    if (e instanceof Forbidden) return Response.json({ error: e.message }, { status: 403 });
    const msg = (e as Error).message ?? "";
    if (msg.startsWith("forbidden:")) return Response.json({ error: msg }, { status: 403 });
    if (msg === "NEXT_REDIRECT" || (e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) return Response.json({ error: "unauthorized" }, { status: 401 });
    console.error(e);
    return Response.json({ error: "server_error" }, { status: 500 });
  }
}
