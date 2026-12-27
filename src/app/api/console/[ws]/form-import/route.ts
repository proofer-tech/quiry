import { NextResponse } from "next/server";
import { gunzipSync } from "node:zlib";
import { requireAccount, Forbidden, assertCanSite } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";
import { db, must } from "@/lib/db";
import { emitFormPreviewed, formImportUndo, formOp } from "@/lib/form-ops";
import { decodeCsv, IMPORT_LIMITS, questionTemplateCsv, readQuestionPlan, warningText } from "@/lib/import-csv";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);

// 설문 가져오기(콘솔). 설문 이름, 사이트(site_id), 질문 CSV 로 비공개 설문과 질문을 만든다. 권한은 그 사이트의 form.manage.
// GET ?template=1 질문 템플릿 CSV
// POST ?action=preview&site_id=<사이트> (본문: CSV 바이트, x-gzip: 1 이면 gzip)  -> 계획만 계산한다. DB 에 쓰지 않는다
// POST ?action=create&site_id=<사이트>&title=<설문 이름>[&name=<파일 이름>&import_id=<uuid>] (본문: preview 와 같다)  -> 같은 계산으로 만든다. { form_id, count, import_id }
// POST ?action=undo&import_id=<가져오기 id>  -> 가져온 설문을 지운다. 되돌릴 수 없으면 409 { error, message }
async function guard(params: Promise<{ ws: string }>, siteId: string | null) {
  const { ws } = await params;
  const ctx = await requireAccount(ws);
  if (ctx.workspace.deleted_at) throw new Forbidden("workspace");
  const site = uuid(siteId);
  if (!site) return { ctx, error: NextResponse.json({ error: "bad_request" }, { status: 400 }) };
  const w = must(await db().from("widgets").select("id").eq("id", site).eq("workspace_id", ctx.workspace.id).maybeSingle());
  if (!w) return { ctx, error: NextResponse.json({ error: "not_found" }, { status: 404 }) };
  await assertCanSite(ctx, "form.manage", site);
  return { ctx, site };
}

async function GET_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  try {
    const { ws } = await params;
    const ctx = await requireAccount(ws);
    if (!ctx.can("form.manage")) throw new Forbidden("form.manage");
    return new NextResponse(questionTemplateCsv(ctx.locale), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${ctx.workspace.slug}-form-questions.csv"`, "cache-control": "no-store" } });
  } catch (e) { return fail(e); }
}

async function POST_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  try {
    const q = new URL(req.url).searchParams, action = q.get("action");
    if (action === "undo") {
      const { ws } = await params;
      const ctx = await requireAccount(ws);
      if (ctx.workspace.deleted_at) throw new Forbidden("workspace");
      const r = await formImportUndo(ctx, q.get("import_id"));
      return NextResponse.json(r.body, { status: r.status });
    }
    if (action !== "preview" && action !== "create") return NextResponse.json({ error: "bad_request" }, { status: 400 });
    const g = await guard(params, q.get("site_id"));
    if (g.error) return g.error;
    let buf = Buffer.from(await req.arrayBuffer());
    if (req.headers.get("x-gzip") === "1") {
      try { buf = gunzipSync(buf, { maxOutputLength: IMPORT_LIMITS.bytes + 1 }); } catch { return NextResponse.json({ error: "too_large" }, { status: 413 }); }
    }
    if (buf.length > IMPORT_LIMITS.bytes) return NextResponse.json({ error: "too_large" }, { status: 413 });
    const plan = readQuestionPlan(decodeCsv(buf));
    if ("error" in plan) return NextResponse.json({ error: plan.error, columns: plan.columns, limit: plan.limit }, { status: 422 });
    const { ctx, site } = g;
    if (action === "preview") {
      // 경고는 빠짐없이 싣는다: 유형을 바꾼 질문은 그 행에 원래 유형(from)과 이유(note), 건너뛰는 줄(질문이 빈 줄)은 warnings
      const byRow = new Map(plan.warnings.filter((w) => w.code !== "noLabel").map((w) => [w.row, w]));
      await emitFormPreviewed(ctx.workspace.id, ctx.account.id, "console", plan.total);
      return NextResponse.json({
        total: plan.total, required: plan.required, changed: plan.changed, lines: plan.lines,
        questions: plan.questions.map((q, i) => { const w = byRow.get(plan.rows[i]); return { ...q, from: w ? w.detail : null, note: w ? warningText(w, ctx.locale) : "" }; }),
        warnings: plan.warnings.filter((w) => w.code === "noLabel").map((w) => ({ row: w.row, code: w.code, text: warningText(w, ctx.locale) })),
      });
    }
    const title = (q.get("title") ?? "").trim();
    if (!title) return NextResponse.json({ error: "invalid_title" }, { status: 400 });
    if (!plan.total) return NextResponse.json({ error: "empty" }, { status: 422 });
    const r = await formOp(ctx, "form-import", { site_id: site, title, questions: plan.questions, file: q.get("name"), import_id: q.get("import_id") });
    return r ? NextResponse.json(r.body, { status: r.status }) : NextResponse.json({ error: "bad_request" }, { status: 400 });
  } catch (e) { return fail(e); }
}

function fail(e: unknown) {
  if (e instanceof Forbidden) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if ((e as Error).message === "NEXT_REDIRECT" || (e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  console.error("form import failed", { msg: (e as Error).message });
  return NextResponse.json({ error: "server_error" }, { status: 500 });
}

// 인증 서버 오류는 401 이 아닌 503
export const GET = logged("console", authGuard(GET_));
export const POST = logged("console", authGuard(POST_));
