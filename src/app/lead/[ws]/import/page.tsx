import { requireAccount } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { importProps } from "@/lib/import-props";
import { ExportButton } from "@/components/console/ExportButton";
import { leadTitle } from "../title";
import ImportSection from "./ImportSection";

export const dynamic = "force-dynamic";
export const generateMetadata = leadTitle("lead.import.title");

// 고객 가져오기와 내보내기. 대화 기록 가져오기는 문의 쪽(설정 > 기본)에 남는다.
export default async function LeadImport({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/${ws}/import`);
  const T = (k: string) => t(ctx.locale, k);
  const { importLabels, importSites, recent } = await importProps(ctx);
  return (
    <div className="q-card q-shell" style={{ padding: 24, overflow: "auto" }}>
      <header className="q-head"><div><h1>{T("lead.import.title")}</h1></div></header>
      <ImportSection ws={ws} sites={importSites} labels={importLabels} recent={recent} canContacts={ctx.can("contact.edit")} canConversations={false} />
      {ctx.can("workspace.export") && (
        <section className="q-sec">
          <h2>{T("settings.privacy.exportTitle")}</h2>
          <span className="q-muted">{T("settings.privacy.exportHint")}</span>
          <div className="q-actions" style={{ display: "flex", gap: 8 }}>
            <ExportButton ws={ws} name={ctx.workspace.name} label={T("settings.privacy.exportJson")} />
            <a className="q-btn outline" href={`/api/console/${ws}/export?format=csv`}>{T("settings.privacy.exportCsv")}</a>
          </div>
        </section>
      )}
    </div>
  );
}
