import { NextResponse } from "next/server";
import { gunzipSync } from "node:zlib";
import { requireAccount, Forbidden, assertCan, canSite, type ConsoleCtx } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";
import { db, must } from "@/lib/db";
import { logProcessing } from "@/lib/processing-log";
import { decodeCsv, IMPORT_LIMITS, templateCsv, type ImportKind, type TableKind } from "@/lib/import-csv";
import {
  applyChunk, belongsTo, buildFormPlan, buildPlan, dropPlan, formQuestions, formTemplateCsv, contactFieldNames, emitPreviewed, importLocale, IMPORT_PERM, isFail, loadPlan, savePlan, skipsCsv, tokenOk, undoImport, workspaceTz, type ExtraChoice, type PlanOpts,
} from "@/lib/import";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const kindOf = (v: unknown): ImportKind | null => (v === "contacts" || v === "conversations" || v === "form_responses" ? v : null);
const csvHeaders = (name: string) => ({ "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" });
const SKIP_SHOWN = 50;

// 미리보기 선택: 파일 전체 사이트와 맞는 필드가 없는 열의 처리. 모르는 값은 무시한다(사이트 id 가 이 워크스페이스 것인지는 계획이 거른다)
function planOpts(q: URLSearchParams): PlanOpts {
  const site = q.get("site");
  let extra: Record<string, ExtraChoice> = {};
  try {
    const raw = JSON.parse(q.get("extra") ?? "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(raw)) if (v === "field" || v === "memo" || v === "skip") extra[k] = v;
  } catch { extra = {}; }
  const d = q.get("extra_default");
  const mail = q.get("mail");
  return { mail: mail === "on" || mail === "off" ? mail : null, site: tokenOk(site) ? site : null, extra, extraDefault: d === "field" || d === "memo" ? d : undefined };
}

// 가져오기(콘솔). 고객은 contact.edit, 대화 기록은 workspace.settings 권한(콘솔 권한 키와 같다).
// 설문 응답(kind form_responses)은 form_id 도 받는다: 권한은 form.manage(그 설문의 사이트 범위까지)
// GET ?template=<종류> 템플릿, GET ?skips=<토큰> 건너뛸 줄 CSV
// POST ?action=preview&kind=<종류> (본문: 파일 바이트, x-gzip: 1 이면 gzip)  -> 미리보기와 계획 토큰. DB 에 쓰지 않는다
//   고객 파일은 site=<사이트 id>(파일 전체 사이트)와 extra=<JSON {열 이름: "field"|"memo"|"skip"}>(맞는 필드가 없는 열 처리, 기본 skip)도 받는다
// POST ?action=apply (본문 JSON {token, n, import_id})  -> 조각 n 반영. 마지막 조각이면 끝낸다
// POST ?action=undo {import_id}, POST ?action=cancel {token}
// 설문 응답은 설문 하나(form_id)에 붙는다: 이 워크스페이스의 설문이어야 하고 그 사이트에서 form.manage 가 있어야 한다
async function guard(params: Promise<{ ws: string }>, kind: ImportKind | null, formId?: string | null): Promise<ConsoleCtx | Response> {
  const { ws } = await params;
  const ctx = await requireAccount(ws);
  if (!kind) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  try { assertCan(ctx, IMPORT_PERM[kind]); } catch (e) { if (e instanceof Forbidden) return NextResponse.json({ error: "forbidden" }, { status: 403 }); throw e; }
  if (ctx.workspace.deleted_at) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (kind === "form_responses") {
    const f = tokenOk(formId) ? must(await db().from("forms").select("widget_id").eq("id", formId).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { widget_id: string } | null : null;
    if (!f) return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (!(await canSite(ctx, "form.manage", f.widget_id))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return ctx;
}

async function GET_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  const q = new URL(req.url).searchParams;
  const tpl = kindOf(q.get("template"));
  if (tpl) {
    const ctx = await guard(params, tpl, q.get("form_id"));
    if (ctx instanceof Response) return ctx;
    const L = await importLocale(ctx.workspace.id);
    const body = tpl === "form_responses" ? formTemplateCsv(await formQuestions(q.get("form_id")!), L) : templateCsv(tpl as TableKind, L, tpl === "contacts" ? await contactFieldNames(ctx.workspace.id) : []);
    return new NextResponse(body, { headers: csvHeaders(`${ctx.workspace.slug}-import-${tpl}.csv`) });
  }
  const token = q.get("skips");
  if (!tokenOk(token)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { ws } = await params;
  const ctx0 = await requireAccount(ws);
  const plan = await loadPlan(ctx0.workspace.id, token);
  if (!plan) return NextResponse.json({ error: "plan_gone" }, { status: 410 });
  const ctx = await guard(params, plan.kind, plan.form_id);
  if (ctx instanceof Response) return ctx;
  return new NextResponse(skipsCsv(plan, ctx.locale), { headers: csvHeaders(`${ctx.workspace.slug}-import-skipped.csv`) });
}

async function POST_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  try {
    const q = new URL(req.url).searchParams;
    const action = q.get("action");
    if (action === "preview") {
      const kind = kindOf(q.get("kind"));
      const formId = q.get("form_id");
      const ctx = await guard(params, kind, formId);
      if (ctx instanceof Response) return ctx;
      let buf = Buffer.from(await req.arrayBuffer());
      if (req.headers.get("x-gzip") === "1") {
        try { buf = gunzipSync(buf, { maxOutputLength: IMPORT_LIMITS.bytes + 1 }); } catch { return NextResponse.json({ error: "too_large" }, { status: 413 }); }
      }
      if (buf.length > IMPORT_LIMITS.bytes) return NextResponse.json({ error: "too_large" }, { status: 413 });
      const wsId = ctx.workspace.id;
      const [text, fname, tz] = [decodeCsv(buf), (q.get("name") ?? "").slice(0, 200), await workspaceTz(wsId)];
      const plan = kind === "form_responses" ? await buildFormPlan(wsId, formId!, text, ctx.locale, fname, tz) : await buildPlan(wsId, kind as TableKind, text, ctx.locale, fname, tz, { ...planOpts(q), can: { term: ctx.can("term.write"), settings: ctx.can("workspace.settings") } });
      if (isFail(plan)) return NextResponse.json({ error: plan.error, message: plan.message }, { status: 422 });
      const token = crypto.randomUUID();
      await savePlan(wsId, token, plan);
      await emitPreviewed(wsId, { type: "operator", id: ctx.account.id }, "console", plan.summary);
      return NextResponse.json({
        token, file_name: plan.file_name, summary: plan.summary, chunks: plan.chunks.length,
        skips: plan.skips.slice(0, SKIP_SHOWN).map((s) => ({ row: s.row, reason: s.reason })),
      });
    }
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (action === "apply" || action === "cancel") {
      const { ws } = await params;
      const wsCtx = await requireAccount(ws);
      if (!tokenOk(b.token)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
      const plan = await loadPlan(wsCtx.workspace.id, b.token);
      if (!plan) return NextResponse.json({ error: "plan_gone" }, { status: 410 });
      const ctx = await guard(params, plan.kind, plan.form_id);
      if (ctx instanceof Response) return ctx;
      if (action === "cancel") { await dropPlan(ctx.workspace.id, b.token); return NextResponse.json({ ok: true }); }
      const n = Number(b.n);
      if (!Number.isInteger(n) || n < 0 || n >= Math.max(plan.chunks.length, 1)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
      let importId: string | null = null;
      if (b.import_id !== undefined && b.import_id !== null) {
        if (!tokenOk(b.import_id)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
        const imp = await belongsTo(ctx.workspace.id, b.import_id);
        if (!imp || imp.kind !== plan.kind) return NextResponse.json({ error: "not_found" }, { status: 404 });
        importId = imp.id;
      } else if (n > 0) return NextResponse.json({ error: "bad_request" }, { status: 400 });
      const step = await applyChunk({ ws: ctx.workspace.id, account: ctx.account.id, via: "console", plan, importId, n });
      if (step.done) {
        await dropPlan(ctx.workspace.id, b.token);
        await logProcessing(ctx, "contact.edit", { type: "import", id: step.import_id }, { import: plan.kind, ...(step.counts ?? {}) });
      }
      return NextResponse.json(step);
    }
    if (action === "undo") {
      const { ws } = await params;
      const wsCtx = await requireAccount(ws);
      if (!tokenOk(b.import_id)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
      const imp = await belongsTo(wsCtx.workspace.id, b.import_id);
      if (!imp) return NextResponse.json({ error: "not_found" }, { status: 404 });
      const ctx = await guard(params, imp.kind, imp.form_id);
      if (ctx instanceof Response) return ctx;
      const r = await undoImport(ctx.workspace.id, ctx.account.id, imp.id);
      await logProcessing(ctx, "contact.edit", { type: "import", id: imp.id }, { undo: imp.kind, ...r });
      return NextResponse.json({ ok: true, ...r });
    }
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  } catch (e) {
    if (e instanceof Forbidden) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const msg = (e as Error).message ?? "";
    if (msg.startsWith("forbidden:")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    if (msg.startsWith("import_blocked:")) return NextResponse.json({ error: "import_blocked", reason: msg.slice("import_blocked:".length) }, { status: 409 });
    if (msg === "import_undo_expired") return NextResponse.json({ error: "undo_expired" }, { status: 409 });
    if (msg === "import_already_undone") return NextResponse.json({ error: "undo_done" }, { status: 409 });
    if (msg === "import_chunk_order" || msg === "import_not_running") return NextResponse.json({ error: "order" }, { status: 409 });
    if (msg === "NEXT_REDIRECT" || (e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    console.error("import failed", { code: (e as { code?: string }).code, msg });
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

// 인증 서버 오류는 401 이 아닌 503
export const GET = logged("console", authGuard(GET_));
export const POST = logged("console", authGuard(POST_));
