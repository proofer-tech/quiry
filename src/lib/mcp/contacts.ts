import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { maskIdentity } from "../identity";
import { convScopeOf, contactInScope, contactScopeOf, json, logProcessingMcp, notFound, requireKey, T, tokOf, type Srv } from "./guard";

export async function identitiesOf(contactIds: string[], pii: boolean) {
  if (!contactIds.length) return new Map<string, { kind: string; value: string; verified: boolean }[]>();
  const rows = must(await db().from("contact_identities").select("contact_id,kind,value,verified_at").in("contact_id", contactIds)) as
    { contact_id: string; kind: string; value: string; verified_at: string | null }[];
  const m = new Map<string, { kind: string; value: string; verified: boolean }[]>();
  for (const r of rows) m.set(r.contact_id, [...(m.get(r.contact_id) ?? []), { kind: r.kind, value: pii ? r.value : maskIdentity(r.kind, r.value), verified: !!r.verified_at }]);
  return m;
}

export function registerContacts(server: Srv) {
  server.registerTool("search_contacts", {
    title: T("mcp.searchContacts.title"),
    description: T("mcp.searchContacts.description"),
    inputSchema: z.object({ query: z.string().min(2).max(100), limit: z.number().int().min(1).max(100).default(20) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    const q = a.query.replace(/[%,()*]/g, " ").trim();
    const cs = await contactScopeOf(t);
    const byName = must(await db().from("contacts").select("id").eq("workspace_id", t.workspaceId).is("merged_into", null).ilike("name", `%${q}%`).limit(a.limit)) as { id: string }[];
    const byIdent = t.keys.has("contact.pii.read")
      ? (must(await db().from("contact_identities").select("contact_id").eq("workspace_id", t.workspaceId).ilike("value", `%${q.toLowerCase()}%`).limit(a.limit)) as { contact_id: string }[]).map((r) => ({ id: r.contact_id }))
      : [];
    // ponytail: 범위 밖 고객을 limit 뒤에 거르니 범위가 좁으면 결과가 limit 보다 적게 나온다
    const ids = [...new Set([...byName, ...byIdent].map((r) => r.id))].filter((i) => !cs || cs.has(i)).slice(0, a.limit);
    if (!ids.length) return json([]);
    const rows = must(await db().from("contacts").select("id,name,external_id,last_seen_at,created_at").in("id", ids).eq("workspace_id", t.workspaceId).is("merged_into", null)) as { id: string }[];
    const idents = await identitiesOf(ids, t.keys.has("contact.pii.read"));
    return json(rows.map((r) => ({ ...r, identities: idents.get(r.id) ?? [] })));
  });

  server.registerTool("get_contact", {
    title: T("mcp.getContact.title"),
    description: T("mcp.getContact.description"),
    inputSchema: z.object({ id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    const c = must(await db().from("contacts").select("id,name,memo,external_id,merged_into,last_seen_at,created_at").eq("id", a.id).eq("workspace_id", t.workspaceId).maybeSingle()) as { id: string; merged_into: string | null } | null;
    const id = c ? (c.merged_into ?? c.id) : "";
    if (!c || !(await contactInScope(t, c.id, id))) return notFound(T("mcp.getContact.notFound"));
    await logProcessingMcp(t, "contact.view", { type: "contact", id });
    const idents = await identitiesOf([id], t.keys.has("contact.pii.read"));
    // 문의 목록은 콘솔과 같은 사이트 범위와 담당 범위를 건다(보기 키가 없으면 convScope 가 빈 결과)
    const convs = t.keys.has("conversation.read.all") || t.keys.has("conversation.read.assigned")
      ? must(await (await convScopeOf(t)).apply(db().from("conversations").select("id,status,last_message_at,last_message_preview,created_at")).eq("contact_id", id).eq("workspace_id", t.workspaceId).order("last_message_at", { ascending: false }))
      : [];
    return json({ contact: { ...c, identities: idents.get(id) ?? [] }, conversations: convs });
  });
}
