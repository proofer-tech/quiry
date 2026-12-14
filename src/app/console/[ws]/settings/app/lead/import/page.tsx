import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { importProps } from "@/lib/import-props";
import ImportSection from "@/app/lead/[ws]/import/ImportSection";

export const dynamic = "force-dynamic";

// 고객 가져오기와 내보내기. 대화 기록 가져오기는 문의 설정(기본)에 남는다.
export default async function LeadImport({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/app/lead/import");
  const T = (k: string) => t(ctx.locale, k);
  const { importLabels, importSites, recent } = await importProps(ctx);
  return (
    <section>
      <h1 className="q-h1">{T("settings.app.lead.import")}</h1>
      <ImportSection ws={ws} locale={ctx.locale} sites={importSites} labels={importLabels} recent={recent} canContacts={ctx.can("contact.edit")} canConversations={false} />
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
