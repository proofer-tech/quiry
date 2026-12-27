import { NextResponse } from "next/server";
import { requireAccount } from "@/lib/console-auth";
import { contactConsent, consentCsv } from "@/lib/contact-consent";
import { logProcessing } from "@/lib/processing-log";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

// 수신 동의 이력 CSV. term.read 권한이 필요하고 이 워크스페이스의 고객만 읽는다.
export async function GET(_req: Request, { params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  if (!ctx.can("term.read") || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const v = await contactConsent(ctx.workspace.id, id);
  await logProcessing(ctx, "consent.export", { type: "contact", id }, { format: "csv", rows: v.events.length + v.notices.length });
  const head = ["at", "item", "kind", "source", "version", "deploy_note", "path", "evidence", "notice_kind", "notice_to", "notice_result", "body", "body_sha256", "ip", "ua", "actor", "subject_ip", "state", "date_column"].map((k) => t(ctx.locale, `console.consent.csv.${k}`));
  return new Response(consentCsv(v, head, t(ctx.locale, "console.consent.undone"), t(ctx.locale, "console.consent.historyOnly")), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${ctx.workspace.slug}-consent-${id.slice(0, 8)}.csv"`, "cache-control": "no-store" } });
}
