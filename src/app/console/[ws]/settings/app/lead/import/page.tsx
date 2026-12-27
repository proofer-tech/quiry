import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { importDialogText } from "@/lib/import-props";
import { recentImports } from "@/lib/import-store";
import LeadImportCard from "./LeadImportCard";

export const dynamic = "force-dynamic";

// 고객 가져오기와 내보내기. 대화 기록 가져오기는 문의 설정(기본)에 남는다.
export default async function LeadImport({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/app/lead/import");
  const T = (k: string) => t(ctx.locale, k);
  const canEdit = ctx.can("contact.edit");
  const recent = canEdit ? await recentImports({ ws: ctx.workspace.id, canTerm: ctx.can("term.write"), canEnableTerm: ctx.can("term.write") && ctx.can("workspace.settings") }) : [];
  const when = new Intl.DateTimeFormat(ctx.locale === "en" ? "en-US" : "ko-KR", { dateStyle: "medium", timeStyle: "short" });
  return (
    <section>
      <h1 className="q-h1">{T("settings.app.lead.import")}</h1>
      {canEdit && (
        <LeadImportCard
          ws={ws} labels={importDialogText(ctx.locale, "set")}
          text={{ title: T("import.contacts.title"), cols: T("import.contacts.cols"), template: T("import.template"), upload: T("import.upload") }}
          recent={recent.map((r) => ({ id: r.import_id, contacts: r.contacts, undoable: !!r.undo_until, token: r.token, text: t(ctx.locale, "import.recent", { at: when.format(new Date(r.at)), summary: t(ctx.locale, "import.recent.contacts", { n: r.contacts.toLocaleString(ctx.locale === "en" ? "en-US" : "ko-KR") }) }) }))}
        />
      )}
      {ctx.can("workspace.export") && (
        <section className="q-sec">
          <h2>{T("settings.privacy.exportTitle")}</h2>
          <span className="q-muted">{T("settings.privacy.exportHint")}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <a className="q-btn outline" href={`/api/console/${ws}/export?format=csv`}>{T("settings.privacy.exportCsv")}</a>
          </div>
        </section>
      )}
    </section>
  );
}
