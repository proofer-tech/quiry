import { applyTags, listFieldDefs, listTags, setFieldValues, tagFieldSnapshot } from "@/lib/lead";
import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { editContact } from "../lead";
import { mergeContactsCore } from "../lead";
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
  source: z.array(z.enum(["widget", "channeltalk", "import"])).optional(),
  first_visit: z.enum(["7d", "30d", "90d"]).optional(),
  view: z.enum(["all", "open", "waiting", "new", "verified", "dup"]).default("all"),
  sort: z.enum(["seen", "conv", "first", "name"]).default("seen"),
  include_drafts: z.boolean().default(false),
  import_id: z.string().uuid().optional(),
};
type FilterArgs = z.infer<z.ZodObject<typeof contactFilterShape>>;

export const toContactQuery = (a: FilterArgs): ContactQuery => ({
  q: a.query?.trim() || undefined, sites: a.sites, status: a.status, who: a.assignees, seen: a.last_seen, contact: a.contact_info, src: a.source, first: a.first_visit, view: a.view, sort: a.sort, drafts: a.include_drafts, imp: a.import_id,
});

// 저장된 검색의 query 문자열: 콘솔 고객 목록 주소의 파라미터 이름과 같다(저장한 검색을 콘솔에서 그대로 연다)
function searchString(a: FilterArgs) {
  const p = new URLSearchParams();
  const add = (k: string, v?: string | string[]) => (Array.isArray(v) ? v : v ? [v] : []).forEach((x) => p.append(k, x));
  add("q", a.query?.trim()); add("site", a.sites); add("st", a.status); add("who", a.assignees); add("seen", a.last_seen);
  add("ct", a.contact_info); add("src", a.source); add("first", a.first_visit); add("imp", a.import_id);
  if (a.include_drafts) add("draft", "1");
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
    inputSchema: z.object({ id: z.string().uuid(), external_id: z.string().max(200).nullable().optional(), name: z.string().max(100).nullable().optional(), memo: z.string().max(4000).nullable().optional(), email: z.string().max(200).nullable().optional(), phone: z.string().max(40).nullable().optional(), fields: z.record(z.string().max(40), z.string().max(1000).nullable()).optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.edit");
    if (no) return no;
    const edit = { name: a.name, memo: a.memo, email: a.email, phone: a.phone, external_id: a.external_id };
    if (Object.values(edit).every((v) => v === undefined) && !a.fields) return notFound(T("mcp.updateContact.nothing"));
    if (a.email !== undefined || a.phone !== undefined) { const nop = requireKey(t, "contact.pii.read"); if (nop) return nop; }
    if (!(await contactInScope(t, a.id))) return notFound(T("mcp.getContact.notFound"));
    await assertOpen(t, a.id);
    // 필드 이름(대소문자 무시)을 id 로 바꾼다. 없는 이름이면 아무것도 바꾸기 전에 멈춘다
    let values: Record<string, string | null> | null = null;
    if (a.fields) {
      const defs = await listFieldDefs(t.workspaceId);
      values = {};
      for (const [n, v] of Object.entries(a.fields)) {
        const d = defs.find((x) => x.name.toLowerCase() === n.trim().toLowerCase());
        if (!d) return notFound(T("mcp.updateContact.unknownField", { name: n }));
        values[d.id] = v;
      }
    }
    let changed: string[] = [];
    if (Object.values(edit).some((v) => v !== undefined)) {
      const r = await editContact(t.workspaceId, a.id, edit);
      if ("error" in r) return notFound(r.error === "not_found" ? T("mcp.getContact.notFound") : r.error);
      changed = r.fields;
      await auditMcp(t, "contact.updated", "contact", a.id, { contact_id: a.id, changed, ...(await tagFieldSnapshot(t.workspaceId, a.id)) });
      await logProcessingMcp(t, "contact.edit", { type: "contact", id: a.id }, { fields: changed });
    }
    if (values) {
      // 이벤트(fields_changed, updated)는 RPC 가 남긴다
      try { await setFieldValues(t.accountId, t.workspaceId, a.id, values); } catch (e) { return notFound(e instanceof Error ? e.message : String(e)); }
      await logProcessingMcp(t, "contact.edit", { type: "contact", id: a.id }, { fields: ["custom_fields"] });
      changed = [...changed, "custom_fields"];
    }
    return json({ ok: true, id: a.id, fields: changed });
  });

  server.registerTool("add_contact_tags", {
    title: T("mcp.addContactTags.title"),
    description: T("mcp.addContactTags.description"),
    inputSchema: z.object({ contact_ids: z.array(z.string().uuid()).min(1).max(100), tags: z.array(z.string().min(1).max(40)).min(1).max(20) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.edit");
    if (no) return no;
    try {
      const r = await applyTags(t.accountId, t.workspaceId, a.contact_ids, { add: a.tags });
      await logProcessingMcp(t, "contact.edit", undefined, { fields: ["tags"], contacts: a.contact_ids.length });
      return json({ ok: true, changed: r.changed, tags: r.tags.map((x) => ({ id: x.id, name: x.name, created: x.created })) });
    } catch (e) { return notFound(e instanceof Error ? e.message : String(e)); }
  });

  server.registerTool("remove_contact_tags", {
    title: T("mcp.removeContactTags.title"),
    description: T("mcp.removeContactTags.description"),
    inputSchema: z.object({ contact_ids: z.array(z.string().uuid()).min(1).max(100), tags: z.array(z.string().min(1).max(40)).min(1).max(20) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.edit");
    if (no) return no;
    const all = await listTags(t.workspaceId);
    const want = new Set(a.tags.map((n) => n.trim().toLowerCase()));
    const hit = all.filter((x) => want.has(x.name.toLowerCase()));
    const unknown = a.tags.filter((n) => !hit.some((x) => x.name.toLowerCase() === n.trim().toLowerCase()));
    if (!hit.length) return json({ ok: true, changed: 0, unknown_tags: unknown });
    try {
      const r = await applyTags(t.accountId, t.workspaceId, a.contact_ids, { remove: hit.map((x) => x.id) });
      await logProcessingMcp(t, "contact.edit", undefined, { fields: ["tags"], contacts: a.contact_ids.length });
      return json({ ok: true, changed: r.changed, unknown_tags: unknown });
    } catch (e) { return notFound(e instanceof Error ? e.message : String(e)); }
  });

  server.registerTool("list_contact_fields", {
    title: T("mcp.listContactFields.title"),
    description: T("mcp.listContactFields.description"),
    inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    const [defs, tags] = await Promise.all([listFieldDefs(t.workspaceId), listTags(t.workspaceId)]);
    return json({ fields: defs.map((d) => ({ id: d.id, name: d.name, kind: d.kind, ...(d.options ? { options: d.options } : {}) })), tags: tags.map((x) => ({ id: x.id, name: x.name, color: x.color })) });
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
    }).select("id,name,query").single()) as { id: string; name: string };
    await auditMcp(t, "saved_search.created", "saved_search", row.id, { name: row.name });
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
    if (rows.length) await auditMcp(t, "saved_search.deleted", "saved_search", a.id);
    return rows.length ? json({ ok: true, id: a.id }) : notFound();
  });
}
