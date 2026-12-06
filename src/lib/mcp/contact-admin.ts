import { tagFieldSnapshot } from "@/lib/contact-tags";
import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { editContact } from "../contact-edit";
import { mergeContactsCore } from "../contact-merge";
import { mergeCandidates } from "../console-data";
import { deleteContactData, logDeletion } from "../privacy";
import type { ContactQuery } from "../crm-data";
import { assertOpen, auditMcp, contactInScope, contactScopeOf, json, logProcessingMcp, mcpCtx, notFound, requireKey, T, tokOf, type Srv } from "./guard";

// 고객 목록 필터와 정렬 인자(콘솔 고객 목록과 같은 값). search_contacts 와 save_search 가 같이 쓴다.
export const contactFilterShape = {
  query: z.string().max(100).optional(),
  sites: z.array(z.string().uuid()).max(50).optional(),
  status: z.array(z.enum(["open", "waiting", "snoozed", "closed", "none"])).optional(),
  assignees: z.array(z.string().uuid()).max(50).optional(),
  last_seen: z.enum(["today", "7d", "30d"]).optional(),
  contact_info: z.array(z.enum(["email", "phone", "verified"])).optional(),
  source: z.array(z.enum(["widget", "channeltalk"])).optional(),
  first_visit: z.enum(["7d", "30d", "90d"]).optional(),
  view: z.enum(["all", "open", "waiting", "new", "verified", "dup"]).default("all"),
  sort: z.enum(["seen", "conv", "first", "name"]).default("seen"),
};
type FilterArgs = z.infer<z.ZodObject<typeof contactFilterShape>>;

export const toContactQuery = (a: FilterArgs): ContactQuery => ({
  q: a.query?.trim() || undefined, sites: a.sites, status: a.status, who: a.assignees, seen: a.last_seen, contact: a.contact_info, src: a.source, first: a.first_visit, view: a.view, sort: a.sort,
});

// 저장된 검색의 query 문자열: 콘솔 고객 목록 주소의 파라미터 이름과 같다(저장한 검색을 콘솔에서 그대로 연다)
function searchString(a: FilterArgs) {
  const p = new URLSearchParams();
  const add = (k: string, v?: string | string[]) => (Array.isArray(v) ? v : v ? [v] : []).forEach((x) => p.append(k, x));
  add("q", a.query?.trim()); add("site", a.sites); add("st", a.status); add("who", a.assignees); add("seen", a.last_seen);
  add("ct", a.contact_info); add("src", a.source); add("first", a.first_visit);
  if (a.view !== "all") add("view", a.view);
  if (a.sort !== "seen") add("sort", a.sort);
  return p.toString().slice(0, 1000);
}

const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => { const r = await q; if (r.error) throw new Error(r.error.message); return r.count ?? 0; };
const head = { count: "exact" as const, head: true };

export function registerContactAdmin(server: Srv) {
  server.registerTool("update_contact", {
    title: T("mcp.updateContact.title"),
    description: T("mcp.updateContact.description"),
    inputSchema: z.object({ id: z.string().uuid(), name: z.string().max(100).nullable().optional(), memo: z.string().max(4000).nullable().optional(), email: z.string().max(200).nullable().optional(), phone: z.string().max(40).nullable().optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.edit");
    if (no) return no;
    const edit = { name: a.name, memo: a.memo, email: a.email, phone: a.phone };
    if (Object.values(edit).every((v) => v === undefined)) return notFound(T("mcp.updateContact.nothing"));
    if (a.email !== undefined || a.phone !== undefined) { const nop = requireKey(t, "contact.pii.read"); if (nop) return nop; }
    if (!(await contactInScope(t, a.id))) return notFound(T("mcp.getContact.notFound"));
    await assertOpen(t, a.id);
    const r = await editContact(t.workspaceId, a.id, edit);
    if ("error" in r) return notFound(r.error === "not_found" ? T("mcp.getContact.notFound") : r.error);
    await auditMcp(t, "contact.updated", "contact", a.id, { contact_id: a.id, changed: r.fields, ...(await tagFieldSnapshot(t.workspaceId, a.id)) });
    await logProcessingMcp(t, "contact.edit", { type: "contact", id: a.id }, { fields: r.fields });
    return json({ ok: true, id: a.id, fields: r.fields });
  });

  server.registerTool("list_merge_candidates", {
    title: T("mcp.listMergeCandidates.title"),
    description: T("mcp.listMergeCandidates.description"),
    inputSchema: z.object({ id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.merge");
    if (no) return no;
    if (!(await contactInScope(t, a.id))) return notFound(T("mcp.getContact.notFound"));
    const own = must(await db().from("contacts").select("id").eq("id", a.id).eq("workspace_id", t.workspaceId).maybeSingle());
    if (!own) return notFound(T("mcp.getContact.notFound"));
    await assertOpen(t, a.id);
    const cs = await contactScopeOf(t);
    // 콘솔과 같은 함수(contact.pii.read 가 없으면 연락처가 마스킹된다). 범위 밖 고객은 뺀다
    const rows = (await mergeCandidates(await mcpCtx(t), a.id)).filter((r) => !cs || cs.has(r.contact_id));
    return json(rows);
  });

  server.registerTool("merge_contacts", {
    title: T("mcp.mergeContacts.title"),
    description: T("mcp.mergeContacts.description"),
    inputSchema: z.object({ from: z.string().uuid(), into: z.string().uuid(), confirm: z.boolean().default(false) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.merge");
    if (no) return no;
    if (a.from === a.into) return notFound(T("mcp.mergeContacts.same"));
    const cs = await contactScopeOf(t);
    if (cs && !(cs.has(a.from) && cs.has(a.into))) return notFound(T("mcp.getContact.notFound"));
    const rows = must(await db().from("contacts").select("id,name").eq("workspace_id", t.workspaceId).is("merged_into", null).in("id", [a.from, a.into])) as { id: string; name: string | null }[];
    if (rows.length !== 2) return notFound(T("mcp.getContact.notFound"));
    await assertOpen(t, a.from, a.into);
    if (!a.confirm) {
      const [cFrom, cInto] = await Promise.all([a.from, a.into].map((id) => count(db().from("conversations").select("id", head).eq("contact_id", id))));
      return json({ confirm_required: true, message: T("mcp.mergeContacts.preview"), from: { id: a.from, name: rows.find((r) => r.id === a.from)?.name ?? null, conversations: cFrom }, into: { id: a.into, name: rows.find((r) => r.id === a.into)?.name ?? null, conversations: cInto } });
    }
    const m = await mergeContactsCore(t.workspaceId, t.accountId, a.from, a.into);
    if (!m) return notFound(T("mcp.getContact.notFound"));
    await logProcessingMcp(t, "contact.merge", { type: "contact", id: m.into }, { from: m.from });
    return json({ ok: true, into: m.into, from: m.from });
  });

  server.registerTool("delete_contact", {
    title: T("mcp.deleteContact.title"),
    description: T("mcp.deleteContact.description"),
    inputSchema: z.object({ id: z.string().uuid(), confirm: z.boolean().default(false) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.delete");
    if (no) return no;
    if (!(await contactInScope(t, a.id))) return notFound(T("mcp.getContact.notFound"));
    const own = must(await db().from("contacts").select("id").eq("id", a.id).eq("workspace_id", t.workspaceId).maybeSingle()) as { id: string } | null;
    if (!own) return notFound(T("mcp.getContact.notFound"));
    await assertOpen(t, a.id);
    if (!a.confirm) {
      const merged = must(await db().from("contacts").select("id").eq("workspace_id", t.workspaceId).eq("merged_into", a.id)) as { id: string }[];
      const cids = [a.id, ...merged.map((m) => m.id)];
      const [conversations, devices, identities] = await Promise.all(["conversations", "devices", "contact_identities"].map((tb) => count(db().from(tb).select("id", head).in("contact_id", cids))));
      return json({ confirm_required: true, message: T("mcp.deleteContact.preview"), id: a.id, merged_contacts: merged.length, conversations, devices, identities });
    }
    await logDeletion("contact", t.workspaceId, t.accountId, await deleteContactData(t.workspaceId, a.id));
    await logProcessingMcp(t, "contact.delete", { type: "contact", id: a.id });
    return json({ ok: true, id: a.id });
  });

  // 저장된 검색은 콘솔처럼 본인 것만 만들고 보고 지운다(공유 없음)
  server.registerTool("list_saved_searches", {
    title: T("mcp.listSavedSearches.title"),
    description: T("mcp.listSavedSearches.description"),
    inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    return json(must(await db().from("saved_searches").select("id,name,query").eq("workspace_id", t.workspaceId).eq("account_id", t.accountId).order("created_at", { ascending: false }).limit(20)));
  });

  server.registerTool("save_search", {
    title: T("mcp.saveSearch.title"),
    description: T("mcp.saveSearch.description"),
    inputSchema: z.object({ name: z.string().max(60), ...contactFilterShape }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    const row = must(await db().from("saved_searches").insert({
      workspace_id: t.workspaceId, account_id: t.accountId, name: a.name.trim().slice(0, 60) || T("mcp.saveSearch.defaultName"), query: searchString(a),
    }).select("id,name,query").single());
    return json(row);
  });

  server.registerTool("delete_search", {
    title: T("mcp.deleteSearch.title"),
    description: T("mcp.deleteSearch.description"),
    inputSchema: z.object({ id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    const rows = must(await db().from("saved_searches").delete().eq("id", a.id).eq("workspace_id", t.workspaceId).eq("account_id", t.accountId).select("id")) as { id: string }[];
    return rows.length ? json({ ok: true, id: a.id }) : notFound();
  });
}
