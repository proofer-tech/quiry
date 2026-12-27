import { requirePermission } from "@/lib/console-auth";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { workspaceTz } from "@/lib/import";
import { importDialogText, importRecentText } from "@/lib/import-props";
import { recentImports } from "@/lib/import-store";
import LeadImportCard from "./LeadImportCard";

export const dynamic = "force-dynamic";

// 고객 가져오기와 내보내기. 대화 기록 가져오기는 문의 설정(기본)에 남는다.
// 잠긴 워크스페이스는 settingsCtx 가 잠금 안내 화면으로 보낸다
export default async function LeadImport({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/app/lead/import");
  const canImport = ctx.can("contact.edit"), canExport = ctx.can("workspace.export");
  if (!canImport && !canExport) await requirePermission(ctx, "contact.edit");
  const T = (k: string) => t(ctx.locale, k);
  const [recent, tz] = canImport ? await Promise.all([
    recentImports({ ws: ctx.workspace.id, canTerm: ctx.can("term.write"), canEnableTerm: ctx.can("term.write") && ctx.can("workspace.settings") }),
    workspaceTz(ctx.workspace.id),
  ]) : [[], ""];
  return (
    <section>
      <h1 className="q-h1">{T("settings.app.lead.import")}</h1>
      <LeadImportCard
        ws={ws}
        imports={canImport ? {
          labels: importDialogText(ctx.locale, "set"), title: T("import.win.contacts.title"), cols: T("import.set.cols"), template: T("import.win.template"), upload: T("import.set.upload"),
          recent: recent.map((r) => ({ id: r.import_id, contacts: r.contacts, undoable: !!r.undo_until, token: r.token, ...importRecentText(ctx.locale, r, tz) })),
        } : null}
        exports={canExport ? { title: T("import.set.export"), cols: T("import.set.exportCols"), download: T("import.set.download") } : null}
      />
    </section>
  );
}
