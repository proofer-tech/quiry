import { NextResponse } from "next/server";
import { gunzipSync } from "node:zlib";
import { requireAccount, Forbidden, assertCan, canSite, type ConsoleCtx } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";
import { db, must } from "@/lib/db";
import { logProcessing } from "@/lib/processing-log";
import { consentTemplateCsv, decodeCsv, IMPORT_LIMITS, templateCsv, type ImportKind, type TableKind } from "@/lib/import-csv";
import {
  applyChunk, belongsTo, buildFormPlan, buildPlan, formQuestions, formTemplateCsv, contactFieldNames, convSites, emitPreviewed, applySends, emitSendsPreviewed, planSends, recentSends, sendView, importLocale, IMPORT_PERM, IMPORT_UNDO_MS, isFail, skipsCsv, undoImport, undoPreview, workspaceTz, type ExtraChoice, type PlanOpts,
} from "@/lib/import";
import { dropDrafts, dropPlan, expiresAt, fileHash, hasConsents, importOf, loadPlan, loadResult, loadSource, openImports, recentImports, savedCount, savePlan, saveSource, tokenOk, type Source, type StoredPlan, type StoredSend } from "@/lib/import-store";
import { askImport, cleanAnswers, type ImportFrom } from "@/lib/import-ask";
import { setService } from "@/lib/settings/services";
import { isTermsName } from "@/lib/import-consent";
import { t } from "@/lib/i18n";
import { sendTemplateCsv } from "@/lib/import-send";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 가져온 설문(form)은 이 계약 밖이라 kind 가 없는 것으로 본다. 되돌리기는 form-import 라우트가 한다
const notForm = (k: ImportKind | "form" | "sends") => (k === "form" ? null : k);
const kindOf = (v: unknown): ImportKind | null => (v === "contacts" || v === "conversations" || v === "form_responses" ? v : null);
const csvHeaders = (name: string) => ({ "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" });
const SKIP_SHOWN = 50;
const SEND_SKIP_SHOWN = 200;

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
// GET ?template=<종류> 템플릿(template=contacts&from=term&site=<id> 는 약관 템플릿), GET ?skips=<토큰> 건너뛸 줄 CSV
// GET (질의 없음) -> {recent: 최근 고객 가져오기}
// POST ?action=preview&kind=<종류> (본문: 파일 바이트, x-gzip: 1 이면 gzip)  -> 미리보기와 계획 토큰. DB 에 쓰지 않는다
//   대화 파일은 site=<사이트 id>(대화가 붙을 사이트, 볼 수 없는 사이트는 403)를 받는다
//   고객 파일은 site=<사이트 id>(파일 전체 사이트)와 extra=<JSON {열 이름: "field"|"memo"|"skip"}>(맞는 필드가 없는 열 처리, 기본 skip)도 받는다
// POST ?action=apply (본문 JSON {token, n, import_id})  -> 조각 n 반영. 마지막 조각이면 끝낸다. saved 는 지금까지 저장한 고객 수
// POST ?action=undo {import_id}, POST ?action=cancel {token}
// 질문하는 가져오기 창(고객, 계약 docs/import.md 3절):
//   POST ?action=plan&kind=contacts&from=lead|term|set&name=&site= (본문: 파일) -> PlanView
//   POST ?action=answer {token, answers?} -> 다시 계산한 PlanView. 파일은 다시 올리지 않는다. answers 가 없으면 보관한 답 그대로(다시 열기, 이어서 하기)
//   GET ?open=1&kind= -> {open: 이어서 할 수 있는 것}, POST ?action=undo_preview {import_id} -> 되돌리면 생기는 일
//   GET ?result=<import_id> -> 줄마다 무엇이 되었는지 CSV(고객). 24시간이 지났거나 되돌렸으면 410
// 시작 전 계획은 올린 사람만, 시작한 가져오기는 같은 권한이 있는 멤버가 연다
// 지난 발송(send.write, 계약 docs/import.md 5절): GET ?template=sends, GET ?kind=sends -> {recent}, GET ?skips=<토큰>
//   POST ?action=preview&kind=sends&name= (본문: 파일), apply {token}, cancel {token}, undo_preview {import_id}, undo {import_id}
// 설문 응답은 설문 하나(form_id)에 붙는다: 이 워크스페이스의 설문이어야 하고 그 사이트에서 form.manage 가 있어야 한다
async function guard(params: Promise<{ ws: string }>, kind: ImportKind | "sends" | null, formId?: string | null): Promise<ConsoleCtx | Response> {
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

// 본문의 파일 바이트. 너무 크면 null
async function readFile(req: Request): Promise<Buffer | null> {
  let buf = Buffer.from(await req.arrayBuffer());
  if (req.headers.get("x-gzip") === "1") {
    try { buf = gunzipSync(buf, { maxOutputLength: IMPORT_LIMITS.bytes + 1 }); } catch { return null; }
  }
  return buf.length > IMPORT_LIMITS.bytes ? null : buf;
}

const err = (error: string, status: number, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status });

// 질문과 숫자를 계산해 계획을 보관한다. src 의 만료 시각은 답을 바꿔도 처음 올린 때 기준이다
async function ask(ctx: ConsoleCtx, token: string, src: Source, first: boolean) {
  const wsId = ctx.workspace.id;
  const r = await askImport({
    ws: wsId, text: src.text, name: src.name, L: ctx.locale, tz: await workspaceTz(wsId), answers: src.answers,
    can: { term: ctx.can("term.write"), settings: ctx.can("workspace.settings") }, from: src.from, site: src.site,
  });
  if ("error" in r) return err(r.error, 422, { message: r.message });
  const { plan, view } = r;
  // 머리글과 예시 줄만 있는 파일은 빈 파일이다. 보관하지 않고 창의 파일 단계에서 알린다
  if (first && !view.file.rows) return err("empty", 422, { message: t(ctx.locale, "import.err.empty") });
  await savePlan(wsId, token, {
    ...plan, view, by: src.by, sha256: src.sha256, expires_at: src.expires_at,
    ...(view.left || view.errors.length || view.nothing_to_save ? { not_ready: true as const } : {}),
    ...(view.questions.some((q) => q.id === "enable_term" && q.answer === "on") ? { enable_term: true as const } : {}),
  });
  await saveSource(wsId, token, { ...src, total: Math.max(plan.chunks.length, 1) });
  if (first) {
    await dropDrafts(wsId, ctx.account.id, token);
    await emitPreviewed(wsId, { type: "operator", id: ctx.account.id }, "console", plan, view);
  }
  return NextResponse.json({ token, expires_at: src.expires_at, ...view, answers: cleanAnswers(src.answers) });
}

async function GET_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  const q = new URL(req.url).searchParams;
  if (q.get("template") === "sends" || q.get("kind") === "sends" && !q.get("open")) {
    const ctx = await guard(params, "sends");
    if (ctx instanceof Response) return ctx;
    if (q.get("template")) return new NextResponse(sendTemplateCsv(await importLocale(ctx.workspace.id)), { headers: csvHeaders(`${ctx.workspace.slug}-import-sends.csv`) });
    return NextResponse.json({ recent: await recentSends(ctx.workspace.id) }, { headers: { "cache-control": "no-store" } });
  }
  const tpl = kindOf(q.get("template"));
  if (tpl) {
    const ctx = await guard(params, tpl, q.get("form_id"));
    if (ctx instanceof Response) return ctx;
    const L = await importLocale(ctx.workspace.id);
    if (tpl === "contacts" && q.get("from") === "term") {
      const site = q.get("site");
      if (!ctx.can("term.write")) return err("forbidden", 403);
      if (!(tokenOk(site) && must(await db().from("widgets").select("id").eq("id", site).eq("workspace_id", ctx.workspace.id).maybeSingle()))) return err("bad_request", 400);
      const items = must(await db().from("consent_items").select("name,template_key").eq("workspace_id", ctx.workspace.id).eq("widget_id", site).order("created_at").order("id")) as { name: string; template_key: string | null }[];
      const others = items.filter((i) => i.template_key !== "marketing_email" && i.template_key !== "marketing_sms" && !isTermsName(i.name)).map((i) => i.name);
      return new NextResponse(consentTemplateCsv(L, others, await contactFieldNames(ctx.workspace.id)), { headers: csvHeaders(`${ctx.workspace.slug}-import-consents.csv`) });
    }
    const body = tpl === "form_responses" ? formTemplateCsv(await formQuestions(q.get("form_id")!), L) : templateCsv(tpl as TableKind, L, tpl === "contacts" ? await contactFieldNames(ctx.workspace.id) : []);
    return new NextResponse(body, { headers: csvHeaders(`${ctx.workspace.slug}-import-${tpl}.csv`) });
  }
  if (q.get("open")) {
    const kind = kindOf(q.get("kind")), formId = q.get("form_id");
    const ctx = await guard(params, kind, formId);
    if (ctx instanceof Response) return ctx;
    const open = await openImports({
      ws: ctx.workspace.id, account: ctx.account.id, kind: kind!, formId: kind === "form_responses" ? formId : null,
      canTerm: ctx.can("term.write"), canEnableTerm: ctx.can("term.write") && ctx.can("workspace.settings"),
    });
    return NextResponse.json({ open }, { headers: { "cache-control": "no-store" } });
  }
  const resultId = q.get("result");
  if (resultId !== null) {
    const { ws } = await params;
    const wsCtx = await requireAccount(ws);
    if (!tokenOk(resultId)) return err("bad_request", 400);
    const imp = await belongsTo(wsCtx.workspace.id, resultId);
    if (!imp) return err("not_found", 404);
    const ctx = await guard(params, notForm(imp.kind), imp.form_id);
    if (ctx instanceof Response) return ctx;
    if (imp.status === "undone" || Date.parse(imp.applied_at ?? imp.created_at) + IMPORT_UNDO_MS <= Date.now()) return err("result_gone", 410);
    const body = await loadResult(ctx.workspace.id, imp.id);
    if (body === null) return err("not_found", 404);
    await logProcessing(ctx, "contact.export", { type: "import", id: imp.id }, { format: "csv", file: "import_result" });
    return new NextResponse(body, { headers: csvHeaders(`${ctx.workspace.slug}-import-result.csv`) });
  }
  if (![...q.keys()].length) {
    const ctx = await guard(params, "contacts");
    if (ctx instanceof Response) return ctx;
    const recent = await recentImports({ ws: ctx.workspace.id, canTerm: ctx.can("term.write"), canEnableTerm: ctx.can("term.write") && ctx.can("workspace.settings") });
    return NextResponse.json({ recent }, { headers: { "cache-control": "no-store" } });
  }
  const token = q.get("skips");
  if (!tokenOk(token)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { ws } = await params;
  const ctx0 = await requireAccount(ws);
  const plan = (await loadPlan(ctx0.workspace.id, token)) as StoredPlan | StoredSend | null;
  if (!plan) return NextResponse.json({ error: "plan_gone" }, { status: 410 });
  const ctx = await guard(params, plan.kind, "form_id" in plan ? plan.form_id : null);
  if (ctx instanceof Response) return ctx;
  if (plan.by && plan.by !== ctx.account.id && !(await importOf(ctx.workspace.id, token))) return err("not_found", 404);
  return new NextResponse(skipsCsv(plan, ctx.locale), { headers: csvHeaders(`${ctx.workspace.slug}-import-skipped.csv`) });
}

async function POST_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  try {
    const q = new URL(req.url).searchParams;
    const action = q.get("action");
    if (action === "preview" && q.get("kind") === "sends") {
      const ctx = await guard(params, "sends");
      if (ctx instanceof Response) return ctx;
      const buf = await readFile(req);
      if (!buf) return err("too_large", 413, { message: t(ctx.locale, "import.err.tooLarge") });
      const wsId = ctx.workspace.id;
      const plan = await planSends(wsId, decodeCsv(buf), ctx.locale, (q.get("name") ?? "").slice(0, 200));
      if ("error" in plan) return err(plan.error, 422, { message: plan.message });
      const token = crypto.randomUUID();
      await savePlan(wsId, token, {
        kind: "sends", file_name: plan.file_name, header: plan.header, skips: plan.skips, rows: plan.rows,
        by: ctx.account.id, sha256: fileHash(buf), file_rows: plan.rows.length + plan.skips.length, expires_at: expiresAt(),
      });
      await emitSendsPreviewed(wsId, { type: "operator", id: ctx.account.id }, "console", plan);
      return NextResponse.json({ token, file_name: plan.file_name, ...sendView(plan, SEND_SKIP_SHOWN) });
    }
    if (action === "preview") {
      const kind = kindOf(q.get("kind"));
      const formId = q.get("form_id");
      const ctx = await guard(params, kind, formId);
      if (ctx instanceof Response) return ctx;
      const buf = await readFile(req);
      if (!buf) return err("too_large", 413);
      const wsId = ctx.workspace.id;
      const [text, fname, tz] = [decodeCsv(buf), (q.get("name") ?? "").slice(0, 200), await workspaceTz(wsId)];
      // 대화는 고른 사이트에 붙는다. 볼 수 없는 사이트는 거절하고, 고르지 않았으면 처음 값이다
      const want = q.get("site");
      const conv = kind === "conversations" ? await convSites(wsId, ctx.account.id, ctx.isOwner) : null;
      if (conv && want && !conv.sites.some((s) => s.id === want)) return err("forbidden", 403);
      const site = conv ? want || conv.site : null;
      const expires = expiresAt(); // DB 를 읽기 전에 잡는다(같은 파일 판정의 기준 시각)
      const plan = kind === "form_responses" ? await buildFormPlan(wsId, formId!, text, ctx.locale, fname, tz) : await buildPlan(wsId, kind as TableKind, text, ctx.locale, fname, tz, { ...planOpts(q), ...(conv ? { site } : {}), can: { term: ctx.can("term.write"), settings: ctx.can("workspace.settings") } });
      if (isFail(plan)) return NextResponse.json({ error: plan.error, message: plan.message }, { status: 422 });
      const token = crypto.randomUUID();
      await savePlan(wsId, token, { ...plan, by: ctx.account.id, sha256: fileHash(buf), expires_at: expires });
      await emitPreviewed(wsId, { type: "operator", id: ctx.account.id }, "console", plan);
      return NextResponse.json({
        token, file_name: plan.file_name, summary: plan.summary, chunks: plan.chunks.length, ...(conv ? { sites: conv.sites, site } : {}),
        skips: plan.skips.slice(0, SKIP_SHOWN).map((s) => ({ row: s.row, reason: s.reason })),
      });
    }
    if (action === "plan") {
      const ctx = await guard(params, q.get("kind") === "contacts" ? "contacts" : null);
      if (ctx instanceof Response) return ctx;
      const from = (q.get("from") ?? "lead") as ImportFrom, site = q.get("site");
      if (!["lead", "term", "set"].includes(from)) return err("bad_request", 400);
      // 약관과 동의 화면에서 열면 그 사이트로 정해진다
      if (from === "term" && !(tokenOk(site) && must(await db().from("widgets").select("id").eq("id", site).eq("workspace_id", ctx.workspace.id).maybeSingle()))) return err("bad_request", 400);
      const buf = await readFile(req);
      if (!buf) return err("too_large", 413);
      const expires = expiresAt();
      return ask(ctx, crypto.randomUUID(), {
        text: decodeCsv(buf), name: (q.get("name") ?? "").slice(0, 200), from, site: tokenOk(site) ? site : null, answers: {},
        by: ctx.account.id, sha256: fileHash(buf), created_at: new Date().toISOString(), expires_at: expires, total: 1,
      }, true);
    }
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (action === "answer") {
      const ctx = await guard(params, "contacts");
      if (ctx instanceof Response) return ctx;
      if (!tokenOk(b.token)) return err("bad_request", 400);
      const src = await loadSource(ctx.workspace.id, b.token);
      if (!src) return err("plan_gone", 410);
      if (await importOf(ctx.workspace.id, b.token)) {
        // 시작한 계획은 바꾸지 않는다. answers 없이 부르면(이어서 하기) 시작할 때의 질문과 숫자를 그대로 준다
        const plan = b.answers === undefined ? await loadPlan(ctx.workspace.id, b.token) : null;
        if (!plan?.view) return err("order", 409);
        if (hasConsents(plan) && !ctx.can("term.write")) return err("forbidden", 403);
        return NextResponse.json({ token: b.token, expires_at: src.expires_at, ...plan.view, answers: cleanAnswers(src.answers) });
      }
      if (src.by !== ctx.account.id) return err("not_found", 404);
      return ask(ctx, b.token, b.answers === undefined ? src : { ...src, answers: b.answers ?? {} }, false);
    }
    if (action === "apply" || action === "cancel") {
      const { ws } = await params;
      const wsCtx = await requireAccount(ws);
      if (!tokenOk(b.token)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
      const plan = (await loadPlan(wsCtx.workspace.id, b.token)) as StoredPlan | StoredSend | null;
      if (!plan) {
        // 마지막 조각의 응답을 못 받고 다시 보낸 경우: 계획은 이미 지웠으니 끝난 가져오기의 결과를 준다
        const did = action === "apply" ? await importOf(wsCtx.workspace.id, b.token) : null;
        const imp = did && (await belongsTo(wsCtx.workspace.id, did.id));
        if (imp?.status !== "applied") return NextResponse.json({ error: "plan_gone" }, { status: 410 });
        const ctx = await guard(params, notForm(imp.kind), imp.form_id);
        if (ctx instanceof Response) return ctx;
        const saved = imp.kind === "sends" ? imp.counts.sends_created : await savedCount(imp.id);
        return NextResponse.json({ import_id: imp.id, n: Number(b.n) || 0, total: (imp.counts.chunk ?? 0) + 1, done: true, counts: imp.counts, saved });
      }
      if (plan.kind === "sends") {
        const ctx = await guard(params, "sends");
        if (ctx instanceof Response) return ctx;
        if (plan.by !== ctx.account.id) return err("not_found", 404);
        if (action === "cancel") { await dropPlan(ctx.workspace.id, b.token); return NextResponse.json({ ok: true }); }
        const { import_id, ...counts } = await applySends(ctx.workspace.id, ctx.account.id, "console", plan, b.token);
        await dropPlan(ctx.workspace.id, b.token);
        return NextResponse.json({ import_id, n: 0, total: 1, done: true, counts, saved: counts.sends_created });
      }
      const ctx = await guard(params, plan.kind, plan.form_id);
      if (ctx instanceof Response) return ctx;
      const started = await importOf(ctx.workspace.id, b.token);
      if (!started && plan.by && plan.by !== ctx.account.id) return err("not_found", 404);
      if (action === "cancel") { await dropPlan(ctx.workspace.id, b.token); return NextResponse.json({ ok: true }); }
      const n = Number(b.n);
      if (!Number.isInteger(n) || n < 0 || n >= Math.max(plan.chunks.length, 1)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
      let importId: string | null = null;
      if (b.import_id !== undefined && b.import_id !== null) {
        if (!tokenOk(b.import_id)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
        const imp = await belongsTo(ctx.workspace.id, b.import_id);
        // plan_token 이 없는 것은 이 계약 전에 시작한 가져오기다
        if (!imp || imp.kind !== plan.kind || (imp.plan_token ? imp.plan_token !== b.token : !!plan.by)) return NextResponse.json({ error: "not_found" }, { status: 404 });
        importId = imp.id;
      } else if (n > 0) return NextResponse.json({ error: "bad_request" }, { status: 400 });
      if (!started && plan.not_ready) return err("not_ready", 409, { message: t(ctx.locale, "import.err.notReady") });
      // DB 는 첫 조각에서야 term.write 를 보므로, 시작하기 전에 여기서 먼저 막는다
      if (hasConsents(plan) && !ctx.can("term.write")) return err("forbidden", 403);
      const enable = n === 0 && !!plan.enable_term;
      if (enable && !(ctx.can("term.write") && ctx.can("workspace.settings"))) return err("forbidden", 403);
      let step;
      try {
        step = await applyChunk({
          ws: ctx.workspace.id, account: ctx.account.id, via: "console", plan, importId, n, token: b.token,
          begun: enable ? () => setService(ctx, "term", true) : undefined,
        });
      } catch (e) {
        // 계획을 만든 뒤 같은 파일이 가져와졌다. 창은 계획을 버리고 파일을 다시 받는다
        if ((e as Error).message === "import_same_file") return err("same_file", 409, { message: t(ctx.locale, "import.err.sameFile") });
        const over = /^over_limit:(\d+):(\d+)$/.exec((e as Error).message ?? "");
        if (!over) throw e;
        const [after, limit] = [Number(over[1]), Number(over[2])];
        return err("over_limit", 409, { after, limit, message: t(ctx.locale, "import.err.overLimit", { after, limit }) });
      }
      if (step.done) {
        await dropPlan(ctx.workspace.id, b.token);
        await logProcessing(ctx, "contact.edit", { type: "import", id: step.import_id }, { import: plan.kind, ...(step.counts ?? {}) });
      }
      return NextResponse.json({ ...step, saved: await savedCount(step.import_id) });
    }
    if (action === "undo") {
      const { ws } = await params;
      const wsCtx = await requireAccount(ws);
      if (!tokenOk(b.import_id)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
      const imp = await belongsTo(wsCtx.workspace.id, b.import_id);
      if (!imp) return NextResponse.json({ error: "not_found" }, { status: 404 });
      const ctx = await guard(params, notForm(imp.kind), imp.form_id);
      if (ctx instanceof Response) return ctx;
      const r = await undoImport(ctx.workspace.id, ctx.account.id, imp.id);
      if (imp.plan_token) await dropPlan(ctx.workspace.id, imp.plan_token); // 멈춘 가져오기를 되돌리면 이어서 할 것이 없다
      if (imp.kind !== "sends") await logProcessing(ctx, "contact.edit", { type: "import", id: imp.id }, { undo: imp.kind, ...r }); // 발송 기록에는 개인정보가 없다
      return NextResponse.json({ ok: true, ...r });
    }
    if (action === "undo_preview") {
      const { ws } = await params;
      const wsCtx = await requireAccount(ws);
      if (!tokenOk(b.import_id)) return err("bad_request", 400);
      const imp = await belongsTo(wsCtx.workspace.id, b.import_id);
      if (!imp) return err("not_found", 404);
      const ctx = await guard(params, notForm(imp.kind), imp.form_id);
      if (ctx instanceof Response) return ctx;
      const r = await undoPreview(ctx.account.id, imp.id); // 24시간과 권한을 DB 가 확인한다
      return NextResponse.json({ ...(imp.kind === "sends" ? { remove_sends: imp.counts.sends_created ?? 0 } : r), until: new Date(Date.parse(imp.applied_at ?? imp.created_at) + IMPORT_UNDO_MS).toISOString() });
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
