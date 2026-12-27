import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { maskIdentity } from "../identity";
import { contactsIndex } from "../crm-data";
import { listFieldDefs, fieldValuesOf, tagsOf } from "../lead";
import { contactFilterShape, toContactQuery } from "./contact-admin";
import { assertOpen, convScopeOf, contactInScope, json, logProcessingMcp, mcpCtx, notFound, requireKey, T, tokOf, type Srv } from "./guard";

export async function identitiesOf(contactIds: string[], pii: boolean) {
  if (!contactIds.length) return new Map<string, { kind: string; value: string; verified: boolean }[]>();
  const rows = must(await db().from("contact_identities").select("contact_id,kind,value,verified_at").in("contact_id", contactIds)) as
    { contact_id: string; kind: string; value: string; verified_at: string | null }[];
  const m = new Map<string, { kind: string; value: string; verified: boolean }[]>();
  for (const r of rows) m.set(r.contact_id, [...(m.get(r.contact_id) ?? []), { kind: r.kind, value: pii ? r.value : maskIdentity(r.kind, r.value), verified: !!r.verified_at }]);
  return m;
}

// 고객 여러 명의 태그 이름과 필드 값(이름 키). 지운 필드는 빠진다.
export async function tagFieldsByName(ws: string, ids: string[]) {
  const [defs, tags, vals] = await Promise.all([listFieldDefs(ws), tagsOf(ws, ids), fieldValuesOf(ws, ids)]);
  return new Map(ids.map((id) => [id, { tags: (tags.get(id) ?? []).map((x) => x.name), fields: Object.fromEntries(defs.filter((d) => vals.get(id)?.[d.id] !== undefined).map((d) => [d.name, vals.get(id)![d.id]])) }]));
}

export function registerContacts(server: Srv) {
  server.registerTool("search_contacts", {
    title: T("mcp.searchContacts.title"),
    description: T("mcp.searchContacts.description"),
    inputSchema: z.object({ ...contactFilterShape, limit: z.number().int().min(1).max(100).default(20), page: z.number().int().min(1).default(1) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    // 콘솔 고객 목록과 같은 함수: 필터, 정렬, 고객 범위, 연락처 마스킹이 같다
    const { rows: page, matched, total } = await contactsIndex(await mcpCtx(t), toContactQuery(a), { limit: a.limit, offset: (a.page - 1) * a.limit });
    const tf = await tagFieldsByName(t.workspaceId, page.filter((r) => !r.locked).map((r) => r.id));
    return json({ total, matched, contacts: page.map((r) => r.locked ? ({
      // 잠긴 고객: 콘솔 목록과 같은 값만(id, 시각, 사이트, 건수). 이름은 "새 고객", 내용과 연락처는 없다
      id: r.id, locked: true, label: T("limit.lockedName"), created_at: r.created_at, first_seen_at: r.firstSeen, conversations: { total: r.total }, sites: r.sites, identities: [],
    }) : ({
      id: r.id, draft: r.draft, name: r.name, label: r.label, source: r.source, created_at: r.created_at, last_seen_at: r.last_seen_at, first_seen_at: r.firstSeen,
      conversations: { total: r.total, open: r.open, snoozed: r.snoozed, closed: r.closed, last_at: r.lastConvAt, waiting_since: r.waitingSince },
      sites: r.sites, assignees: r.assignees, identities: r.identities.map((i) => ({ kind: i.kind, value: i.display, verified: !!i.verified_at })), ...tf.get(r.id),
    })) });
  });

  server.registerTool("get_contact", {
    title: T("mcp.getContact.title"),
    description: T("mcp.getContact.description"),
    inputSchema: z.object({ id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    const c = must(await db().from("contacts").select("id,name,memo,external_id,draft,merged_into,last_seen_at,created_at").eq("id", a.id).eq("workspace_id", t.workspaceId).is("deleted_at", null).maybeSingle()) as { id: string; merged_into: string | null } | null;
    const id = c ? (c.merged_into ?? c.id) : "";
    if (!c || !(await contactInScope(t, c.id, id))) return notFound(T("mcp.getContact.notFound"));
    await assertOpen(t, id);
    await logProcessingMcp(t, "contact.view", { type: "contact", id });
    const idents = await identitiesOf([id], t.keys.has("contact.pii.read"));
    // 문의 목록은 콘솔과 같은 사이트 범위와 담당 범위를 건다(보기 키가 없으면 convScope 가 빈 결과)
    const convs = t.keys.has("conversation.read.all") || t.keys.has("conversation.read.assigned")
      ? must(await (await convScopeOf(t)).apply(db().from("conversations").select("id,status,last_message_at,last_message_preview,created_at")).eq("contact_id", id).eq("workspace_id", t.workspaceId).order("last_message_at", { ascending: false }))
      : [];
    const tf = (await tagFieldsByName(t.workspaceId, [id])).get(id);
    return json({ contact: { ...c, identities: idents.get(id) ?? [], ...tf }, conversations: convs });
  });
}
