import "server-only";
import { z } from "zod";
import { consentBlocked, consentStatus, dbDeps, MAX_ENTRIES, writeConsents } from "../consent-api";
import { db, must } from "../db";
import { cmdConsent, getDraft, getItem, grantedCount, importConsentItems, listItems, replacedBy, termSites } from "../consent-items";
import { t as tr } from "../i18n";
import { NOTICE_MAX, previewNotice, scheduleNotice } from "../term-notify";
import { NOTICE_REASONS, REASON_MAX, noticeReason, notifyByDefault, priorVers, reasonArgs } from "../term-notice-rule";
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

// notify 를 빼고 게시하려는 판이 알리기 기본 조건이면 동의한 사람 수, 아니면 null. 판이 없거나 이미 게시했으면 cmd_consent 가 거절하게 둔다
async function mustChooseNotify(wsId: string, textId: string, effectiveOn?: string, postedOn?: string): Promise<number | null> {
  const x = must(await db().from("consent_texts").select("item_id,effective_on,body,published_at").eq("workspace_id", wsId).eq("id", textId).maybeSingle()) as { item_id: string; effective_on: string; body: string; published_at: string | null } | null;
  if (!x || x.published_at) return null;
  const got = await getItem(wsId, x.item_id);
  if (!got) return null;
  const consenters = await grantedCount(wsId, x.item_id);
  return notifyByDefault({ consenters, effectiveOn: effectiveOn ?? x.effective_on, postedOn, prior: priorVers(got.versions, x.body) }, new Date()) ? consenters : null;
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

// 개인정보 수집, 이용 동의(privacy)는 바뀐 내용을 새로 동의받아야 한다는 표시. 게시, 고지, 미리보기 결과에 붙인다
async function reconsent(wsId: string, itemId: string | undefined): Promise<{ reconsent_required?: true; reconsent_note?: string }> {
  const i = itemId ? must(await db().from("consent_items").select("template_key").eq("workspace_id", wsId).eq("id", itemId).maybeSingle()) as { template_key: string | null } | null : null;
  return i?.template_key === "privacy" ? { reconsent_required: true, reconsent_note: T("mcp.consent.reconsentNote") } : {};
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
      // 길이와 IP 형식은 writeConsents 가 항목별로 거절한다(여기서 막으면 호출 전체가 실패한다)
      path: z.string().optional().describe(T("mcp.recordConsent.path")),
      evidence: z.string().optional().describe(T("mcp.recordConsent.evidence")),
      ip: z.string().optional().describe(T("mcp.recordConsent.ip")),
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
  const fail = (e: unknown) => {
    const m = String((e as Error)?.message ?? "fail");
    for (const c of ["notify_too_close", "notice_exists", "notice_message_too_long", "notice_reason_invalid", "notice_reason_too_long", "text_not_published", "text_effective_passed"]) if (m.includes(c)) return err(c);
    return err(m.slice(0, 200));
  };
  const notice = z.string().max(NOTICE_MAX);
  // 바뀐 이유: 고지 메일에 한 문장으로 들어간다. reason_text 는 reason=custom 일 때만
  const why = { reason: z.enum(NOTICE_REASONS).optional().describe("바뀐 이유 / why it changes: feature, law, wording, custom"), reason_text: z.string().max(REASON_MAX).optional().describe("reason=custom 일 때 이유 / your own reason") };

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
    inputSchema: z.object({ text_id: uid, deploy_note: z.string().max(500), agreed: z.boolean().optional(), effective_on: day.optional(), posted_on: day.optional().describe("게시일(과거 약관 이관용) / original posting date"), notify: z.enum(["none", "consenters"]).optional(), unfavorable: z.boolean().optional(), notice_message: notice.optional(), ...why }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const note = a.deploy_note.trim();
    const no = requireKey(t, "term.write") ?? (a.agreed !== true || !note ? err(T("mcp.publishConsentText.needAgreed")) : await gate(t, "term.write"));
    if (no) return no;
    const to = a.notify === "consenters" ? "consenters" : "none";
    const r0 = noticeReason(a.reason, a.reason_text);
    if (r0 === "invalid") return err("notice_reason_invalid");
    try {
      const n = a.notify ? null : await mustChooseNotify(t.workspaceId, a.text_id, a.effective_on, a.posted_on);
      if (n !== null) {
        const v = { n: String(n) };
        return err(`notify_required: ${tr("ko", "mcp.publishConsentText.notifyRequired", v)} ${T("mcp.publishConsentText.notifyRequired", v)}`);
      }
      const r0p = await cmdConsent<{ item_id?: string; notify_at?: string | null }>(t.workspaceId, t.accountId, "text_publish", { text_id: a.text_id, deploy_note: note, ...(a.effective_on ? { effective_on: a.effective_on } : {}), ...(a.posted_on ? { posted_on: a.posted_on } : {}), notify: to, unfavorable: to === "consenters" && a.unfavorable === true, ...(a.notice_message?.trim() ? { notice_message: a.notice_message.trim() } : {}), ...reasonArgs(r0) });
      const r = { ...r0p, ...(await reconsent(t.workspaceId, r0p.item_id)) };
      if (to !== "consenters" || !r.notify_at) return json(r);
      // 배포는 끝났다. 예약이 실패하면 배포를 되돌리지 않고 알린다(콘솔과 같다)
      try { return json({ ...r, notice: await scheduleNotice(t.workspaceId, { type: "token", id: t.apiTokenId, via: "mcp" }, a.text_id) }); } catch { return json({ ...r, notice: null, warn: "notify_schedule_failed" }); }
    } catch (e) { return fail(e); }
  });

  server.registerTool("notify_consent_text", {
    title: T("mcp.notifyConsentText.title"), description: T("mcp.notifyConsentText.description"),
    inputSchema: z.object({ text_id: uid, unfavorable: z.boolean().optional(), send_at: z.string().max(40).optional().describe('"now" 또는 ISO 시각 / "now" or an ISO time'), message: notice.optional(), ...why }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await gate(t, "term.write");
    if (no) return no;
    if (a.send_at && a.send_at !== "now" && Number.isNaN(Date.parse(a.send_at))) return err("invalid_send_at");
    const r0 = noticeReason(a.reason, a.reason_text);
    if (r0 === "invalid") return err("notice_reason_invalid");
    try {
      const latest = await replacedBy(t.workspaceId, a.text_id);
      if (latest) return err(`text_superseded: ${latest}`);
      const done = await cmdConsent<Record<string, unknown>>(t.workspaceId, t.accountId, "text_notify", { text_id: a.text_id, unfavorable: a.unfavorable === true, ...(a.send_at ? { send_at: a.send_at } : {}), ...(a.message?.trim() ? { notice_message: a.message.trim() } : {}), ...reasonArgs(r0) });
      const r = { ...done, ...(await reconsent(t.workspaceId, done.item_id as string | undefined)) };
      try { return json({ ...r, notice: await scheduleNotice(t.workspaceId, { type: "token", id: t.apiTokenId, via: "mcp" }, a.text_id) }); } catch { return json({ ...r, notice: null, warn: "notify_schedule_failed" }); }
    } catch (e) { return fail(e); }
  });

  server.registerTool("preview_consent_notice", {
    title: T("mcp.previewConsentNotice.title"), description: T("mcp.previewConsentNotice.description"),
    inputSchema: z.object({ text_id: uid, unfavorable: z.boolean().optional(), message: notice.optional(), ...why }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await gate(t, "term.read");
    if (no) return no;
    const r0 = noticeReason(a.reason, a.reason_text);
    if (r0 === "invalid") return err("notice_reason_invalid");
    const p = await previewNotice(t.workspaceId, a.text_id, { ...(a.message !== undefined ? { message: a.message.trim() || null } : {}), ...(r0 ? { reason: r0 } : {}) });
    if (!p) return err(T("mcp.error.notFound"));
    const tx = must(await db().from("consent_texts").select("item_id").eq("workspace_id", t.workspaceId).eq("id", a.text_id).maybeSingle()) as { item_id: string } | null;
    return json({ ...p, ...(await reconsent(t.workspaceId, tx?.item_id)) });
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
