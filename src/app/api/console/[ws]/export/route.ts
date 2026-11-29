import { NextResponse } from "next/server";
import { requireAccount, Forbidden, assertCan } from "@/lib/console-auth";
import { audit } from "@/lib/settings";
import { logProcessing } from "@/lib/processing-log";
import { contactsCsv, exportWorkspace } from "@/lib/privacy";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 데이터 내보내기: 고객, 연락처, 대화, 메시지. ?format=json(기본) 또는 csv(고객만). 삭제 예약 중에도 된다.
export async function GET(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws);
  try { assertCan(ctx, "workspace.export"); } catch (e) {
    if (e instanceof Forbidden) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    throw e;
  }
  const csv = new URL(req.url).searchParams.get("format") === "csv";
  const data = await exportWorkspace(ctx.workspace.id);
  await audit(ctx, "workspace.exported", "workspace", ctx.workspace.id, { format: csv ? "csv" : "json", contacts: data.contacts.length, messages: data.messages.length });
  await logProcessing(ctx, "contact.export", { type: "workspace", id: ctx.workspace.id }, { format: csv ? "csv" : "json", contacts: data.contacts.length });
  const stamp = new Date().toISOString().slice(0, 10);
  const name = `${ctx.workspace.slug}-${csv ? "contacts" : "export"}-${stamp}.${csv ? "csv" : "json"}`;
  return new NextResponse(csv ? contactsCsv(data) : JSON.stringify({ workspace: { slug: ctx.workspace.slug, name: ctx.workspace.name }, exported_at: new Date().toISOString(), ...data }, null, 1), {
    headers: { "content-type": csv ? "text/csv; charset=utf-8" : "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
