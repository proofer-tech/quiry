import "server-only";
import { z } from "zod";
import { consentBlocked, consentStatus, dbDeps, MAX_ENTRIES, writeConsents } from "../consent-api";
import { db, must } from "../db";
import { cmdConsent, getDraft, getItem, importConsentItems, listItems, termSites } from "../consent-items";
import { contactInScope, err, json, requireKey, T, tokOf, type Srv } from "./guard";

// 공개 동의 API(/api/v1/consents)와 같은 동작. 읽기는 term.read, 쓰기는 term.write
const site = z.string().max(80).optional().describe("사이트 키 / site key (item is a key, not an id)");
const UUID = /^[0-9a-f-]{36}$/i;
const ref = { contact_id: z.string().uuid().optional(), external_id: z.string().max(200).optional().describe("회원 식별 필드 / your member id") };

// 사이트 키 -> 사이트 id. 없으면 site_required(키를 안 줌), site_not_found
async function siteId(wsId: string, key: string | undefined): Promise<{ id: string } | { error: string }> {
  if (!key) return { error: "site_required" };
  const s = (await termSites(wsId)).find((x) => x.key === key);
  return s ? { id: s.id } : { error: "site_not_found" };
}

// 항목을 키(template_key)로 부르는 도구용 연결: 항목 id 면 사이트 없이 되고, 키면 그 사이트 안에서만 찾는다(marketing = marketing_email)
async function siteDeps(t: ReturnType<typeof tokOf>, key: string | undefined, items: string[]): Promise<{ deps: ReturnType<typeof dbDeps> } | { error: string }> {
  let sid: string | null = null;
  if (items.some((i) => !UUID.test(i))) { const s = await siteId(t.workspaceId, key); if ("error" in s) return s; sid = s.id; }
  const deps = dbDeps((id) => contactInScope(t, id));
  deps.item = async (ws, k) => {
    if (UUID.test(k)) return must(await db().from("consent_items").select("id").eq("workspace_id", ws).eq("id", k).maybeSingle()) as { id: string } | null;
    return must(await db().from("consent_items").select("id").eq("workspace_id", ws).eq("widget_id", sid!).eq("template_key", k === "marketing" ? "marketing_email" : k).maybeSingle()) as { id: string } | null;
  };
  return { deps };
}

export function registerConsent(server: Srv) {
  server.registerTool("get_consent_status", {
    title: T("mcp.getConsentStatus.title"),
    description: T("mcp.getConsentStatus.description"),
    inputSchema: z.object({ ...ref, item: z.string().max(80).optional(), site }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "term.read");
    if (no) return no;
    if (await consentBlocked(t.workspaceId)) return err(T("mcp.error.workspaceLocked"));
    const d = await siteDeps(t, a.site, a.item ? [a.item] : []);
    if ("error" in d) return err(d.error);
    const r = await consentStatus(d.deps, t.workspaceId, a, a.item);
    return "error" in r ? err(r.error) : json(r);
  });

  server.registerTool("record_consent", {
    title: T("mcp.recordConsent.title"),
    description: T("mcp.recordConsent.description"),
    inputSchema: z.object({ entries: z.array(z.object({
      ...ref, item: z.string().max(80), action: z.enum(["grant", "withdraw"]), occurred_at: z.string().optional(), text_version: z.string().optional(), source: z.enum(["api", "import"]).optional(),
    })).min(1).max(MAX_ENTRIES), site }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "term.write");
    if (no) return no;
    if (await consentBlocked(t.workspaceId)) return err(T("mcp.error.workspaceLocked"));
    const d = await siteDeps(t, a.site, a.entries.map((e) => e.item));
    if ("error" in d) return err(d.error);
    return json({ results: await writeConsents(d.deps, t.workspaceId, t.accountId, a.entries, { via: "mcp", token_id: t.apiTokenId }) });
  });

  // 약관 항목 본문 작성 흐름(콘솔 term 화면과 같은 cmd_consent). 읽기 term.read, 쓰기 term.write
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => new Date(d).toISOString().slice(0, 10) === d && d >= "1990-01-01" && d <= "2100-12-31");
  const body = z.string().min(1).max(1_000_000);
  const uid = z.string().uuid();
  const gate = async (t: ReturnType<typeof tokOf>, key: string) => requireKey(t, key) ?? ((await consentBlocked(t.workspaceId)) ? err(T("mcp.error.workspaceLocked")) : null);
  const fail = (e: unknown) => err(/notify_too_close/.test(String((e as Error)?.message)) ? "notify_too_close" : String((e as Error)?.message ?? "fail").slice(0, 200));

  server.registerTool("list_consent_items", { title: T("mcp.listConsentItems.title"), description: T("mcp.listConsentItems.description"), inputSchema: z.object({ site: z.string().max(80).describe("사이트 키 / site key") }) }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await gate(t, "term.read");
    if (no) return no;
    const s = await siteId(t.workspaceId, a.site);
    return "error" in s ? err(s.error) : json({ items: await listItems(t.workspaceId, s.id) });
  });

  server.registerTool("create_consent_item", { title: T("mcp.createConsentItem.title"), description: T("mcp.createConsentItem.description"), inputSchema: z.object({ site: z.string().max(80).describe("사이트 키 / site key"), name: z.string().min(1).max(80) }) }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await gate(t, "term.write");
    if (no) return no;
    const s = await siteId(t.workspaceId, a.site);
    if ("error" in s) return err(s.error);
    try { return json(await cmdConsent(t.workspaceId, t.accountId, "item_create", { site_id: s.id, name: a.name })); } catch (e) { return fail(e); }
  });

  server.registerTool("get_consent_item", { title: T("mcp.getConsentItem.title"), description: T("mcp.getConsentItem.description"), inputSchema: z.object({ item_id: uid }) }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await gate(t, "term.read");
    if (no) return no;
    const got = await getItem(t.workspaceId, a.item_id);
    return got ? json({ ...got, draft: await getDraft(t.workspaceId, a.item_id) }) : err(T("mcp.error.notFound"));
  });

  server.registerTool("create_consent_draft", { title: T("mcp.createConsentDraft.title"), description: T("mcp.createConsentDraft.description"), inputSchema: z.object({ item_id: uid, effective_on: day, body }) }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await gate(t, "term.write");
    if (no) return no;
    if (!(await getItem(t.workspaceId, a.item_id))) return err(T("mcp.error.notFound"));
    try { return json(await cmdConsent(t.workspaceId, t.accountId, "text_create", { item_id: a.item_id, effective_on: a.effective_on, body: a.body })); } catch (e) { return fail(e); }
  });

  server.registerTool("update_consent_draft", { title: T("mcp.updateConsentDraft.title"), description: T("mcp.updateConsentDraft.description"), inputSchema: z.object({ text_id: uid, body }) }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await gate(t, "term.write");
    if (no) return no;
    try { return json(await cmdConsent(t.workspaceId, t.accountId, "text_update", { text_id: a.text_id, body: a.body })); } catch (e) { return fail(e); } // 배포한 문구는 DB 가 거절한다
  });

  server.registerTool("publish_consent_text", {
    title: T("mcp.publishConsentText.title"), description: T("mcp.publishConsentText.description"),
    inputSchema: z.object({ text_id: uid, deploy_note: z.string().max(500), agreed: z.boolean().optional(), effective_on: day.optional(), posted_on: day.optional().describe("게시일(과거 약관 이관용) / original posting date"), notify: z.enum(["none", "consenters"]).optional(), unfavorable: z.boolean().optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const note = a.deploy_note.trim();
    const no = requireKey(t, "term.write") ?? (a.agreed !== true || !note ? err(T("mcp.publishConsentText.needAgreed")) : await gate(t, "term.write"));
    if (no) return no;
    const to = a.notify === "consenters" ? "consenters" : "none";
    try { return json(await cmdConsent(t.workspaceId, t.accountId, "text_publish", { text_id: a.text_id, deploy_note: note, ...(a.effective_on ? { effective_on: a.effective_on } : {}), ...(a.posted_on ? { posted_on: a.posted_on } : {}), notify: to, unfavorable: to === "consenters" && a.unfavorable === true })); } catch (e) { return fail(e); }
  });

  server.registerTool("copy_consent_items", {
    title: T("mcp.copyConsentItems.title"), description: T("mcp.copyConsentItems.description"),
    inputSchema: z.object({ from_site: z.string().max(80), to_site: z.string().max(80), item_ids: z.array(uid).min(1).max(50), overwrite_item_ids: z.array(uid).max(50).optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await gate(t, "term.write");
    if (no) return no;
    const [f, to] = [await siteId(t.workspaceId, a.from_site), await siteId(t.workspaceId, a.to_site)];
    if ("error" in f) return err(f.error);
    if ("error" in to) return err(to.error);
    try { return json(await importConsentItems(t.workspaceId, t.accountId, f.id, to.id, a.item_ids, a.overwrite_item_ids ?? [])); } catch (e) { return fail(e); }
  });
}
