import "server-only";
import { z } from "zod";
import { COL_ROLES, decodeCsv, questionTemplateCsv, readQuestionPlan, templateCsv, warningText, type ImportKind, type TableKind } from "../import-csv";
import { emitFormPreviewed, formOp, formUndoRefusal } from "../form-ops";
import { applyAll, belongsTo, buildFormPlan, buildPlan, emitPreviewed, formQuestions, formTemplateCsv, contactFieldNames, convSites, applySends, emitSendsPreviewed, planSends, sendView, importLocale, IMPORT_PERM, IMPORT_UNDO_MS, isFail, tokenOk, undoImport, undoPreview, workspaceTz, type Plan } from "../import";
import { askImport } from "../import-ask";
import { dropPlan, fileHash } from "../import-store";
import { db, must } from "../db";
import { sendTemplateCsv } from "../import-send";
import { t as tr } from "../i18n";
import { canSiteMcp, Forbidden, denied, err, json, logProcessingMcp, mcpCtx, notFound, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

// 데이터 가져오기 MCP 짝. 고객은 콘솔 가져오기 창과 같은 질문과 숫자(askImport, from=lead), 대화와 응답은 같은 계획 함수를 쓰고 반영은 모두 applyAll 이다(계약 docs/import.md 4절).
// 고객은 contact.edit, 대화 기록은 workspace.settings(콘솔과 같은 키). 응답은 모델 컨텍스트로 들어가므로 CSV 는 1MB 로 줄인다.
const CSV_MAX = 1_000_000;
const SKIPS_SHOWN = 100;

// 설문 응답 가져오기는 설문 하나에 붙는다: 이 워크스페이스의 설문이어야 하고 그 사이트에서 form.manage 가 있어야 한다(콘솔 라우트와 같은 판정).
// 없는 설문과 다른 워크스페이스 설문은 같은 notFound, 사이트 범위 밖은 권한 거부
async function formGuard(t: Tok, formId: string, siteId?: string) {
  const no = requireKey(t, IMPORT_PERM.form_responses);
  if (no) return no;
  if (!tokenOk(formId)) return notFound();
  const f = siteId ?? (must(await db().from("forms").select("widget_id").eq("id", formId).eq("workspace_id", t.workspaceId).maybeSingle()) as { widget_id: string } | null)?.widget_id;
  if (!f) return notFound();
  return (await canSiteMcp(t, "form.manage", f)) ? null : denied("form.manage");
}

// 기계가 읽을 거절(계약 docs/import.md 4절). 본문과 structuredContent 에 같은 값을 둔다
const refuse = (body: { error: string } & Record<string, unknown>) => ({ ...err(JSON.stringify(body)), structuredContent: body });

// 반영. DB 가 시작을 거절하면 over_limit 이나 same_file 응답을 돌려준다(고객, 대화, 설문 응답이 같다)
// planned: 계획을 만들기 시작한 시각
async function write(t: Tok, kind: ImportKind, plan: Plan & { sha256?: string }, csv: string, planned: string, begun?: () => Promise<unknown>) {
  let counts: Record<string, number>;
  try { counts = await applyAll(t.workspaceId, t.accountId, "mcp", { ...plan, sha256: fileHash(Buffer.from(csv, "utf8")), planned_at: planned }, begun); }
  catch (e) {
    if ((e as Error).message === "import_same_file") return { refused: refuse({ error: "same_file", message: tr((await mcpCtx(t)).locale, "import.err.sameFile") }) };
    const over = /^over_limit:(\d+):(\d+)$/.exec((e as Error).message ?? "");
    if (!over) throw e;
    return { refused: refuse({ error: "over_limit", after: Number(over[1]), limit: Number(over[2]) }) };
  }
  await logProcessingMcp(t, "contact.edit", { type: "import", id: String(counts.import_id) }, { import: kind, ...counts });
  return { counts };
}

async function contactsRun(t: Tok, csv: string, dry: boolean, answers: Record<string, unknown>) {
  const no = requireKey(t, IMPORT_PERM.contacts);
  if (no) return no;
  const ctx = await mcpCtx(t);
  if (ctx.workspace.deleted_at) return denied(IMPORT_PERM.contacts);
  const planned = new Date().toISOString();
  const r = await askImport({
    ws: t.workspaceId, text: csv, L: ctx.locale, tz: await workspaceTz(t.workspaceId), answers,
    can: { term: t.keys.has("term.write"), settings: t.keys.has("workspace.settings") },
  });
  if ("error" in r) return err(r.message);
  const { plan, view } = r;
  if (dry) {
    await emitPreviewed(t.workspaceId, { type: "operator", id: t.accountId }, "mcp", plan, view);
    return json({ dry_run: true, ...view });
  }
  if (view.left) return refuse({ error: "questions_left", questions: view.questions.filter((q) => q.required && q.answer === null) });
  if (view.errors.length) return refuse({ error: "invalid_answers", errors: view.errors });
  const { over, after, max, consented_only } = view.limit;
  if (over) return refuse({ error: "over_limit", after, limit: max, ...(consented_only ? { consented_only } : {}) });
  // 약관과 동의를 켜겠다고 답했으면 시작이 통과한 뒤에 켠다(콘솔과 같다)
  const enable = view.questions.some((q) => q.id === "enable_term" && q.answer === "on");
  const w = await write(t, "contacts", plan, csv, planned, enable ? async () => (await import("../settings/services")).setService(ctx, "term", true) : undefined);
  if (w.refused) return w.refused;
  return json({ dry_run: false, import_id: w.counts.import_id, applied: w.counts, ...view });
}

// 대화 기록과 설문 응답
async function run(t: Tok, kind: "conversations" | "form_responses", csv: string, dry: boolean, formId?: string, siteId?: string) {
  const no = kind === "form_responses" ? await formGuard(t, formId!) : requireKey(t, IMPORT_PERM[kind]);
  if (no) return no;
  const ctx = await mcpCtx(t);
  if (ctx.workspace.deleted_at) return denied(IMPORT_PERM[kind]);
  const tz = await workspaceTz(t.workspaceId);
  const conv = kind === "conversations" ? await convSites(t.workspaceId, t.accountId, ctx.isOwner) : null;
  if (conv && siteId && !conv.sites.some((s) => s.id === siteId)) return denied("conversation.read.all"); // 볼 수 없는 사이트(콘솔과 같다)
  const site = conv ? siteId ?? conv.site : null;
  const planned = new Date().toISOString();
  const plan = kind === "form_responses" ? await buildFormPlan(t.workspaceId, formId!, csv, ctx.locale, "mcp", tz) : await buildPlan(t.workspaceId, kind, csv, ctx.locale, "mcp", tz, { site });
  if (isFail(plan)) return err(plan.message);
  const view = { ...plan.summary, ...(conv ? { sites: conv.sites, site } : {}), skipped_rows: plan.skips.slice(0, SKIPS_SHOWN).map((s) => ({ row: s.row, reason: s.reason })), skipped_rows_truncated: plan.skips.length > SKIPS_SHOWN };
  if (dry) {
    await emitPreviewed(t.workspaceId, { type: "operator", id: t.accountId }, "mcp", plan);
    return json({ dry_run: true, ...view });
  }
  // 모두 이미 있는 응답이면 빈 가져오기 기록을 만들지 않는다(최근 가져오기의 되돌리기를 가리지 않게)
  if (kind === "form_responses" && !plan.summary.responses && plan.summary.existing_responses) return json({ dry_run: false, import_id: null, applied: { responses: 0 }, ...view });
  const w = await write(t, kind, plan, csv, planned);
  if (w.refused) return w.refused;
  return json({ dry_run: false, import_id: w.counts.import_id, applied: w.counts, ...view });
}

// 지난 발송. 콘솔과 같은 planSends, applySends 를 쓴다
async function sendsRun(t: Tok, csv: string, dry: boolean) {
  const no = requireKey(t, IMPORT_PERM.sends);
  if (no) return no;
  const ctx = await mcpCtx(t);
  if (ctx.workspace.deleted_at) return denied(IMPORT_PERM.sends);
  const plan = await planSends(t.workspaceId, csv, ctx.locale, "mcp");
  if ("error" in plan) return err(plan.message);
  const view = { ...sendView(plan, SKIPS_SHOWN), skips_truncated: plan.skips.length > SKIPS_SHOWN };
  if (dry) {
    await emitSendsPreviewed(t.workspaceId, { type: "operator", id: t.accountId }, "mcp", plan);
    return json({ dry_run: true, ...view });
  }
  const { import_id, ...applied } = await applySends(t.workspaceId, t.accountId, "mcp", { ...plan, sha256: fileHash(Buffer.from(csv, "utf8")), file_rows: plan.rows.length + plan.skips.length }, null);
  return json({ dry_run: false, import_id, applied, ...view });
}

// 설문 질문 가져오기(설문 만들기). 콘솔 form-import 라우트와 같은 계획 함수(readQuestionPlan)와 같은 만들기 명령(formOp form-import)을 쓴다.
// 권한은 그 사이트의 form.manage. 만들어진 설문은 비공개이고 24시간 안에 undo_import 로 되돌린다. 이벤트는 SQL 이 낸다.
async function formImportRun(t: Tok, siteId: string, title: string, csv: string, dry: boolean) {
  const no = requireKey(t, "form.manage");
  if (no) return no;
  const ctx = await mcpCtx(t);
  if (ctx.workspace.deleted_at) return denied("form.manage");
  const w = must(await db().from("widgets").select("id").eq("id", siteId).eq("workspace_id", t.workspaceId).maybeSingle());
  if (!w) return notFound();
  if (!(await canSiteMcp(t, "form.manage", siteId))) return denied("form.manage");
  const plan = readQuestionPlan(decodeCsv(Buffer.from(csv, "utf8")));
  if ("error" in plan) return err(plan.error === "missingColumn" ? `missing column: ${plan.columns}` : plan.error === "tooManyRows" ? `too many questions (max ${plan.limit})` : plan.error);
  const view = { total: plan.total, required: plan.required, changed: plan.changed, questions: plan.questions, warnings: plan.warnings.map((x) => ({ row: x.row, code: x.code, text: warningText(x, ctx.locale) })) };
  if (!plan.total) return err("empty");
  if (dry) {
    await emitFormPreviewed(t.workspaceId, t.accountId, "mcp", plan.total);
    return json({ dry_run: true, ...view });
  }
  if (!title.trim()) return err("invalid_title");
  let r;
  try { r = await formOp(ctx, "form-import", { site_id: siteId, title, questions: plan.questions, _meta: { token_id: t.tokenId } }); } catch (e) { if (e instanceof Forbidden) return denied(e.key); throw e; }
  if (!r) return err("unsupported");
  if (r.status !== 200) return err(JSON.stringify(r.body));
  return json({ dry_run: false, ...(r.body as object), ...view });
}

export function registerImport(server: Srv) {
  server.registerTool("get_form_question_template", {
    title: T("mcp.getFormQuestionTemplate.title"),
    description: T("mcp.getFormQuestionTemplate.description"),
    inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "form.manage");
    if (no) return no;
    return { content: [{ type: "text" as const, text: questionTemplateCsv(await importLocale(t.workspaceId)) }] };
  });

  server.registerTool("import_form_csv", {
    title: T("mcp.importFormCsv.title"),
    description: T("mcp.importFormCsv.description"),
    inputSchema: z.object({
      site_id: z.string().uuid().describe(T("mcp.importFormCsv.param.siteId")),
      title: z.string().max(60).describe(T("mcp.importFormCsv.param.title")),
      csv: z.string().max(CSV_MAX).describe(T("mcp.importFormCsv.param.csv")),
      dry_run: z.boolean().default(true).describe(T("mcp.importFormCsv.param.dryRun")),
    }),
  }, async (a, ctx) => formImportRun(tokOf(ctx), a.site_id, a.title, a.csv, a.dry_run));

  server.registerTool("get_import_template", {
    title: T("mcp.getImportTemplate.title"),
    description: T("mcp.getImportTemplate.description"),
    inputSchema: z.object({ kind: z.enum(["contacts", "conversations", "sends"]).describe(T("mcp.getImportTemplate.param.kind")) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, IMPORT_PERM[a.kind]);
    if (no) return no;
    const loc = await importLocale(t.workspaceId);
    if (a.kind === "sends") return { content: [{ type: "text" as const, text: sendTemplateCsv(loc) }] };
    return { content: [{ type: "text" as const, text: templateCsv(a.kind, loc, a.kind === "contacts" ? await contactFieldNames(t.workspaceId) : []) }] };
  });

  server.registerTool("import_contacts_csv", {
    title: T("mcp.importContactsCsv.title"),
    description: T("mcp.importContactsCsv.description"),
    inputSchema: z.object({
      csv: z.string().max(CSV_MAX).describe(T("mcp.importContactsCsv.param.csv")),
      dry_run: z.boolean().default(true).describe(T("mcp.importContactsCsv.param.dryRun")),
      site_id: z.string().uuid().optional().describe(T("mcp.importContactsCsv.param.siteId")),
      stibee_mail: z.enum(["on", "off"]).optional().describe(T("mcp.importContactsCsv.param.stibeeMail")),
      extra_columns: z.record(z.string(), z.enum(["field", "memo", "skip"])).optional().describe(T("mcp.importContactsCsv.param.extraColumns")),
      enable_term: z.enum(["on", "skip"]).optional().describe(T("mcp.importContactsCsv.param.enableTerm")),
      ad_channel: z.enum(["mail", "sms", "both"]).optional().describe(T("mcp.importContactsCsv.param.adChannel")),
      no_date: z.enum(["join", "drop"]).optional().describe(T("mcp.importContactsCsv.param.noDate")),
      terms: z.enum(["text", "none"]).optional().describe(T("mcp.importContactsCsv.param.terms")),
      terms_texts: z.array(z.object({ body: z.string().max(100_000), effective_on: z.string().max(10) })).max(20).optional().describe(T("mcp.importContactsCsv.param.termsTexts")),
      columns: z.record(z.string(), z.enum(COL_ROLES)).optional().describe(T("mcp.importContactsCsv.param.columns")),
      consented_only: z.boolean().optional().describe(T("mcp.importContactsCsv.param.consentedOnly")),
    }),
  }, async ({ csv, dry_run, site_id, extra_columns, ...rest }, ctx) => contactsRun(tokOf(ctx), csv, dry_run, { ...rest, site: site_id, extra: extra_columns }));

  server.registerTool("import_conversations_csv", {
    title: T("mcp.importConversationsCsv.title"),
    description: T("mcp.importConversationsCsv.description"),
    inputSchema: z.object({
      csv: z.string().max(CSV_MAX).describe(T("mcp.importConversationsCsv.param.csv")),
      dry_run: z.boolean().default(true).describe(T("mcp.importConversationsCsv.param.dryRun")),
      site_id: z.string().uuid().optional().describe(T("mcp.importConversationsCsv.param.siteId")),
    }),
  }, async (a, ctx) => run(tokOf(ctx), "conversations", a.csv, a.dry_run, undefined, a.site_id));

  server.registerTool("import_sends_csv", {
    title: T("mcp.importSendsCsv.title"),
    description: T("mcp.importSendsCsv.description"),
    inputSchema: z.object({ csv: z.string().max(CSV_MAX).describe(T("mcp.importSendsCsv.param.csv")), dry_run: z.boolean().default(true).describe(T("mcp.importSendsCsv.param.dryRun")) }),
  }, async (a, ctx) => sendsRun(tokOf(ctx), a.csv, a.dry_run));

  server.registerTool("get_form_import_template", {
    title: T("mcp.getFormImportTemplate.title"),
    description: T("mcp.getFormImportTemplate.description"),
    inputSchema: z.object({ form_id: z.string().uuid().describe(T("mcp.formImport.param.formId")) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = await formGuard(t, a.form_id);
    if (no) return no;
    const loc = await importLocale(t.workspaceId);
    return { content: [{ type: "text" as const, text: formTemplateCsv(await formQuestions(a.form_id), loc) }] };
  });

  server.registerTool("import_form_responses_csv", {
    title: T("mcp.importFormResponsesCsv.title"),
    description: T("mcp.importFormResponsesCsv.description"),
    inputSchema: z.object({
      form_id: z.string().uuid().describe(T("mcp.formImport.param.formId")),
      csv: z.string().max(CSV_MAX).describe(T("mcp.importFormResponsesCsv.param.csv")),
      dry_run: z.boolean().default(true).describe(T("mcp.importFormResponsesCsv.param.dryRun")),
    }),
  }, async (a, ctx) => run(tokOf(ctx), "form_responses", a.csv, a.dry_run, a.form_id));

  server.registerTool("undo_import", {
    title: T("mcp.undoImport.title"),
    description: T("mcp.undoImport.description"),
    inputSchema: z.object({
      import_id: z.string().uuid().describe(T("mcp.undoImport.param.importId")),
      dry_run: z.boolean().default(false).describe(T("mcp.undoImport.param.dryRun")),
    }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const imp = await belongsTo(t.workspaceId, a.import_id);
    if (!imp) return notFound(T("import.err.notFound"));
    // 가져온 설문(form)과 설문 응답은 그 설문 사이트의 form.manage 로 판정한다. 지운 설문은 form_id 가 비어 키만 본다
    const no = (imp.kind === "form" || imp.kind === "form_responses") && imp.form_id ? await formGuard(t, imp.form_id)
      : requireKey(t, imp.kind === "form" ? "form.manage" : IMPORT_PERM[imp.kind]);
    if (no) return no;
    const loc = (await mcpCtx(t)).locale;
    try {
      const pre = await undoPreview(t.accountId, imp.id);
      // DB 는 계정의 권한만 본다. 동의를 되돌리려면 토큰에도 term.write 가 있어야 한다
      if (pre.void_consents && !t.keys.has("term.write")) return denied("term.write");
      const until = new Date(Date.parse(imp.applied_at ?? imp.created_at) + IMPORT_UNDO_MS).toISOString();
      // 설문은 고객 수가 아니라 지울 설문과 질문 수를 준다(미리 보기의 판정은 같다)
      if (a.dry_run) return json({ dry_run: true, import_id: imp.id, ...(imp.kind === "form" ? { removed_forms: 1, questions: imp.counts.questions } : imp.kind === "sends" ? { remove_sends: imp.counts.sends_created ?? 0 } : pre), until });
      const r = await undoImport(t.workspaceId, t.accountId, imp.id);
      if (imp.plan_token) await dropPlan(t.workspaceId, imp.plan_token); // 멈춘 가져오기를 되돌리면 이어서 할 것이 없다
      if (imp.kind !== "form" && imp.kind !== "sends") await logProcessingMcp(t, "contact.edit", { type: "import", id: imp.id }, { undo: imp.kind, ...r }); // 설문과 발송 되돌리기는 개인정보를 다루지 않는다
      return json({ undone: true, import_id: imp.id, ...r });
    } catch (e) {
      const m = (e as Error).message;
      const why = formUndoRefusal(e, loc);
      if (why) return err(why.message);
      if (m === "forbidden:form.manage") return denied("form.manage");
      if (m === "forbidden:term.write") return denied("term.write");
      throw e;
    }
  });
}
