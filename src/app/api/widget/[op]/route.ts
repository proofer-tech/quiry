import { db, rpc } from "@/lib/db";
import { normIdentity } from "@/lib/identity";
import {
  HttpError, authVisitor, checkVerification, fail, listMyConversations, myConversation, myIdentities,
  startVerification, verifyIdentityHash, widgetTheme,
} from "@/lib/widget";

export const dynamic = "force-dynamic";

type Body = Record<string, unknown>;
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : null);

export async function GET(req: Request, { params }: { params: Promise<{ op: string }> }) {
  try {
    const { op } = await params;
    const v = await authVisitor(req);
    const u = new URL(req.url);
    if (op === "conversations") return Response.json({ conversations: await listMyConversations(v) });
    if (op === "conversation") return Response.json(await myConversation(v, u.searchParams.get("id") ?? ""));
    throw new HttpError(404, "not_found");
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ op: string }> }) {
  try {
    const { op } = await params;
    const v = await authVisitor(req);
    const b = ((await req.json().catch(() => ({}))) ?? {}) as Body;

    switch (op) {
      case "boot": {
        const user = b.user as { id?: string; email?: string; name?: string; hash?: string } | undefined;
        if (user?.id && user.hash && verifyIdentityHash(v.widget.identity_secret, String(user.id), String(user.hash))) {
          const email = user.email ? normIdentity("email", String(user.email))?.value ?? null : null;
          const r = await rpc<{ contact_id: string }>("cmd_contact_identify_external", {
            p_device: v.deviceId, p_external_id: String(user.id).slice(0, 200), p_email: email, p_name: str(user.name, 100),
          });
          v.contactId = r.contact_id;
        }
        const [conversations, identities, contact] = await Promise.all([
          listMyConversations(v),
          myIdentities(v),
          db().from("contacts").select("name").eq("id", v.contactId).single(),
        ]);
        return Response.json({
          contactId: v.contactId,
          name: contact.data?.name ?? null,
          identities,
          conversations,
          workspace: { name: v.workspace.name, settings: { businessHours: (v.workspace.settings as Body).businessHours ?? null } },
          theme: widgetTheme(v),
        });
      }
      case "send": {
        const body = str(b.body, 4000)?.trim();
        if (!body) throw new HttpError(400, "empty_body");
        const since = new Date(Date.now() - 60_000).toISOString();
        const recent = await db().from("messages").select("id", { count: "exact", head: true })
          .eq("sender_contact_id", v.contactId).gte("created_at", since);
        if ((recent.count ?? 0) >= 10) throw new HttpError(429, "too_fast");
        const r = await rpc<{ conversation_id: string; message_id: string; created: boolean }>("cmd_contact_send", {
          p_device: v.deviceId, p_widget: v.widget.id, p_conversation: str(b.conversation_id, 40),
          p_body: body, p_spot: str(b.spot, 60), p_page_url: str(b.page_url, 500),
        });
        return Response.json(r);
      }
      case "read":
        await rpc("cmd_contact_read", { p_device: v.deviceId, p_conversation: str(b.conversation_id, 40) });
        return Response.json({ ok: true });
      case "heartbeat":
        await rpc("device_heartbeat", { p_device: v.deviceId, p_conversation: str(b.conversation_id, 40), p_open: !!b.open });
        return Response.json({ ok: true });
      case "identity": {
        const id = normIdentity(String(b.kind), String(b.value ?? ""));
        if (!id) throw new HttpError(400, "invalid_identity");
        const r = await rpc<{ needs_verification: boolean; already_verified: boolean }>("cmd_contact_add_identity", {
          p_device: v.deviceId, p_kind: id.kind, p_value: id.value, p_name: str(b.name, 100),
        });
        return Response.json({ ...r, kind: id.kind, value: id.value, identities: await myIdentities(v) });
      }
      case "verify-start": {
        const id = normIdentity(String(b.kind), String(b.value ?? ""));
        if (!id) throw new HttpError(400, "invalid_identity");
        await startVerification(v, id.kind, id.value);
        return Response.json({ ok: true, kind: id.kind, value: id.value });
      }
      case "verify": {
        const id = normIdentity(String(b.kind), String(b.value ?? ""));
        if (!id) throw new HttpError(400, "invalid_identity");
        await checkVerification(v, id.kind, id.value, String(b.code ?? ""));
        const r = await rpc<{ contact_id: string; merged: number }>("cmd_contact_verified", { p_device: v.deviceId, p_kind: id.kind, p_value: id.value });
        v.contactId = r.contact_id;
        return Response.json({ contactId: r.contact_id, merged: r.merged, conversations: await listMyConversations(v), identities: await myIdentities(v) });
      }
      case "notify-pref": {
        const id = normIdentity(String(b.kind), String(b.value ?? ""));
        if (!id) throw new HttpError(400, "invalid_identity");
        await db().from("contact_identities").update({ notify: !!b.notify }).eq("contact_id", v.contactId).eq("kind", id.kind).eq("value", id.value);
        return Response.json({ identities: await myIdentities(v) });
      }
    }
    throw new HttpError(404, "not_found");
  } catch (e) {
    return fail(e);
  }
}
