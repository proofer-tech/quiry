import "server-only";
import { z } from "zod";
import { t as tr } from "../i18n";
import { templateCsv, type ImportKind, type TableKind } from "../import-csv";
import { applyAll, belongsTo, buildFormPlan, buildPlan, emitPreviewed, formQuestions, formTemplateCsv, importLocale, IMPORT_PERM, isFail, tokenOk, undoImport, workspaceTz, type Plan } from "../import";
import { db, must } from "../db";
import { canSiteMcp, denied, err, json, logProcessingMcp, mcpCtx, notFound, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

// 데이터 가져오기 MCP 짝. 콘솔 /import 와 같은 계획 함수(buildPlan)와 같은 반영 함수(applyAll)를 쓰므로 dry_run 의 수는 사람 미리보기와 같다.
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

async function run(t: Tok, kind: ImportKind, csv: string, dry: boolean, formId?: string) {
  const no = kind === "form_responses" ? await formGuard(t, formId!) : requireKey(t, IMPORT_PERM[kind]);
  if (no) return no;
  const ctx = await mcpCtx(t);
  if (ctx.workspace.deleted_at) return err(tr(ctx.locale, "mcp.error.permissionDenied", { permission: IMPORT_PERM[kind] }));
  const tz = await workspaceTz(t.workspaceId);
  const plan = kind === "form_responses" ? await buildFormPlan(t.workspaceId, formId!, csv, ctx.locale, "mcp", tz) : await buildPlan(t.workspaceId, kind as TableKind, csv, ctx.locale, "mcp", tz);
  if (isFail(plan)) return err(plan.message);
  const view = (p: Plan) => ({ ...p.summary, skipped_rows: p.skips.slice(0, SKIPS_SHOWN).map((s) => ({ row: s.row, reason: s.reason })), skipped_rows_truncated: p.skips.length > SKIPS_SHOWN });
  if (dry) {
    await emitPreviewed(t.workspaceId, { type: "operator", id: t.accountId }, "mcp", plan.summary);
    return json({ dry_run: true, ...view(plan) });
  }
  const counts = await applyAll(t.workspaceId, t.accountId, "mcp", plan);
  await logProcessingMcp(t, "contact.edit", { type: "import", id: String(counts.import_id) }, { import: kind, ...counts });
  return json({ dry_run: false, import_id: counts.import_id, applied: counts, ...view(plan) });
}

export function registerImport(server: Srv) {
  server.registerTool("get_import_template", {
    title: T("mcp.getImportTemplate.title"),
    description: T("mcp.getImportTemplate.description"),
    inputSchema: z.object({ kind: z.enum(["contacts", "conversations"]).describe(T("mcp.getImportTemplate.param.kind")) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, IMPORT_PERM[a.kind]);
    if (no) return no;
    const loc = await importLocale(t.workspaceId);
    return { content: [{ type: "text" as const, text: templateCsv(a.kind, loc) }] };
  });

  server.registerTool("import_contacts_csv", {
    title: T("mcp.importContactsCsv.title"),
    description: T("mcp.importContactsCsv.description"),
    inputSchema: z.object({ csv: z.string().max(CSV_MAX).describe(T("mcp.importContactsCsv.param.csv")), dry_run: z.boolean().default(true).describe(T("mcp.importContactsCsv.param.dryRun")) }),
  }, async (a, ctx) => run(tokOf(ctx), "contacts", a.csv, a.dry_run));

  server.registerTool("import_conversations_csv", {
    title: T("mcp.importConversationsCsv.title"),
    description: T("mcp.importConversationsCsv.description"),
    inputSchema: z.object({ csv: z.string().max(CSV_MAX).describe(T("mcp.importConversationsCsv.param.csv")), dry_run: z.boolean().default(true).describe(T("mcp.importConversationsCsv.param.dryRun")) }),
  }, async (a, ctx) => run(tokOf(ctx), "conversations", a.csv, a.dry_run));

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
    inputSchema: z.object({ import_id: z.string().uuid().describe(T("mcp.undoImport.param.importId")) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const imp = await belongsTo(t.workspaceId, a.import_id);
    if (!imp) return notFound(T("import.err.notFound"));
    const no = imp.kind === "form_responses" && imp.form_id ? await formGuard(t, imp.form_id) : requireKey(t, IMPORT_PERM[imp.kind]);
    if (no) return no;
    const loc = (await mcpCtx(t)).locale;
    try {
      const r = await undoImport(t.workspaceId, t.accountId, imp.id);
      await logProcessingMcp(t, "contact.edit", { type: "import", id: imp.id }, { undo: imp.kind, ...r });
      return json({ undone: true, import_id: imp.id, ...r });
    } catch (e) {
      const m = (e as Error).message;
      if (m === "import_undo_expired") return err(tr(loc, "import.err.undoExpired"));
      if (m === "import_already_undone") return err(tr(loc, "import.err.undoDone"));
      throw e;
    }
  });
}
