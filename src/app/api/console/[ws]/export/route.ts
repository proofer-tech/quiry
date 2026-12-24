import { NextResponse } from "next/server";
import { requireAccount, Forbidden, assertCan, type ConsoleCtx } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";
import { audit } from "@/lib/settings";
import { logProcessing } from "@/lib/processing-log";
import { attachmentPathOk } from "@/lib/attachment-rules";
import { signAttachmentUrl } from "@/lib/attachment-storage";
import { importLocale } from "@/lib/import";
import { contactsCsv, exportContacts, exportChunk, exportZipStream, getExport, recentExport, startExport, EXPORT_TTL_MS, type ExportActor } from "@/lib/privacy";
import { hasFeature } from "@/lib/plan-table";
import { rpc } from "@/lib/db";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";
// Business 스트림이 끝까지 가도록 300초(Vercel Hobby fluid 상한, Pro 기본값). 넘으면 끊기고 클라이언트가 순차 조각으로 이어 받는다.
export const maxDuration = 300;

type Ctx = ConsoleCtx & { workspace: ConsoleCtx["workspace"] & { plan?: string } };
const actorOf = (ctx: Ctx): ExportActor => ({ type: "operator", id: ctx.account.id });
const isPartner = (ctx: Ctx) => hasFeature(ctx.workspace, "bulk_export"); // 전체를 파일로 받는 내보내기(Business 이상)
// Free 는 한 번에 내려받기(JSON, ZIP)가 잠긴다(CSV 는 그대로). 삭제 예약과 잠금 중에는 내보내기가 마지막 통로라 플랜과 상관없이 연다.
const bulkOk = (ctx: Ctx) => isPartner(ctx) || !!ctx.workspace.deleted_at || !!ctx.workspace.locked_at;
const businessOnly = () => NextResponse.json({ error: "business_only" }, { status: 403 });
const fileName = (ctx: Ctx, kind: string, ext: string) => `${ctx.workspace.slug}-${kind}-${new Date().toISOString().slice(0, 10)}.${ext}`;

async function auth(params: Promise<{ ws: string }>): Promise<Ctx | Response> {
  const { ws } = await params;
  const ctx = (await requireAccount(ws, undefined, { allowLocked: true, allowOverLimit: true })) as Ctx;
  try { assertCan(ctx, "workspace.export"); } catch (e) {
    if (e instanceof Forbidden) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    throw e;
  }
  return ctx;
}

// GET ?format=csv: 고객 CSV(제한 없음). GET ?id=<내보내기>&chunk=<n>: 조각 하나.
// GET ?id=<내보내기>&file=<저장 경로>: 첨부 원본 하나(Business 의 zip 이어 받기용). Free 는 문의함에서 파일마다 받는다.
// 삭제 예약(해지) 중에도 플랜 규칙 그대로 된다.
async function GET_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  const ctx = await auth(params);
  if (ctx instanceof Response) return ctx;
  const q = new URL(req.url).searchParams;
  if (q.get("format") === "csv") {
    const data = await exportContacts(ctx.workspace.id);
    await audit(ctx, "workspace.exported", "workspace", ctx.workspace.id, { format: "csv", contacts: data.contacts.length });
    await logProcessing(ctx, "contact.export", { type: "workspace", id: ctx.workspace.id }, { format: "csv", contacts: data.contacts.length });
    return new NextResponse(contactsCsv(data, await importLocale(ctx.workspace.id)), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${fileName(ctx, "contacts", "csv")}"`, "cache-control": "no-store" },
    });
  }
  if (!bulkOk(ctx)) return businessOnly();
  const exp = await getExport(ctx.workspace.id, q.get("id") ?? "");
  if (!exp) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const file = q.get("file");
  if (file !== null) {
    if (!isPartner(ctx)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    if (Date.now() - Date.parse(exp.startedAt) > EXPORT_TTL_MS) return NextResponse.json({ error: "expired" }, { status: 410 });
    if (!attachmentPathOk(file, ctx.workspace.id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const url = await signAttachmentUrl(file);
    const r = url ? await fetch(url) : null;
    if (!r?.ok || !r.body) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return new Response(r.body, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
  }
  const n = Number(q.get("chunk"));
  if (!Number.isInteger(n) || n < 1) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const r = await exportChunk(ctx.workspace.id, exp, n, actorOf(ctx), { sequential: !isPartner(ctx) });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.error === "expired" ? 410 : r.error === "past_end" ? 404 : 409 });
  return NextResponse.json(r, { headers: { "cache-control": "no-store" } });
}

// POST: 내보내기 시작. Free 는 하루 1회(24시간 안에 시작한 것이 있으면 429 와 그 내보내기를 돌려주어 이어 받게 한다).
// Business 는 횟수 제한 없이 이 응답으로 export.json 과 첨부 원본을 zip 하나로 스트리밍한다(x-export-id 헤더로 이어 받기 정보를 준다).
// 해지, 삭제 예약 예외는 없다(결정이력 2026-12-01).
async function POST_(_req: Request, { params }: { params: Promise<{ ws: string }> }) {
  const ctx = await auth(params);
  if (ctx instanceof Response) return ctx;
  if (!bulkOk(ctx)) return businessOnly();
  const wsId = ctx.workspace.id, partner = isPartner(ctx);
  // 한 번에 내려받기(zip 스트림)는 워크스페이스가 시작하는 크레딧 행동이라 잔액이 0 이면 시작 전에 막는다(한도 없는 플랜은 null 이라 통과).
  // 조각으로 받는 내보내기(Free)는 데이터 이동 권리라 막지 않고 잠긴 문의도 들어간다.
  if (partner && (await rpc<number | null>("credit_available", { p_ws: wsId }).catch(() => null)) === 0) return NextResponse.json({ error: "credit_exhausted" }, { status: 402 });
  if (!partner) {
    // ponytail: 확인과 시작 기록 사이가 원자적이지 않아 같은 순간 두 시작은 둘 다 통과할 수 있다. 문제가 되면 DB 함수로 잠근다
    const prev = await recentExport(wsId);
    if (prev) return NextResponse.json({ error: "daily_limit", id: prev.id, chunks: prev.chunks, mode: "chunks" }, { status: 429 });
  }
  const exp = await startExport(wsId, actorOf(ctx), partner ? "stream" : "chunks");
  await audit(ctx, "workspace.exported", "workspace", wsId, { format: "json", export_id: exp.id, chunks: exp.chunks });
  await logProcessing(ctx, "contact.export", { type: "workspace", id: wsId }, { format: "json", export_id: exp.id });
  if (!partner) return NextResponse.json({ id: exp.id, chunks: exp.chunks, mode: "chunks" }, { headers: { "cache-control": "no-store" } });
  const head = { workspace: { slug: ctx.workspace.slug, name: ctx.workspace.name }, exported_at: exp.cutoff };
  return new Response(exportZipStream(wsId, exp, head, actorOf(ctx)), {
    headers: {
      "content-type": "application/zip", "content-disposition": `attachment; filename="${fileName(ctx, "export", "zip")}"`,
      "cache-control": "no-store", "x-export-id": exp.id, "x-export-chunks": String(exp.chunks), "x-export-mode": "stream",
    },
  });
}

// 인증 서버 오류는 401 이 아닌 503
export const GET = logged("console", authGuard(GET_));
export const POST = logged("console", authGuard(POST_));
