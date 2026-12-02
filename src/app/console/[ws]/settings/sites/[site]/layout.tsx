import { notFound } from "next/navigation";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { visibleSites } from "@/lib/settings/sites";
import SiteIcon from "@/components/console/SiteIcon";
import SiteTabs from "./SiteTabs";

export const dynamic = "force-dynamic";

// 사이트 화면 틀: 머리(파비콘, 이름, 도메인)와 탭. 권한 범위 밖 사이트는 없는 사이트와 같이 404 로 막는다
export default async function SiteLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string; site: string }> }) {
  const { ws, site } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/sites/${site}`);
  const s = (await visibleSites(ctx)).find((x) => x.key === site);
  if (!s) notFound();
  const w = must(await db().from("widgets").select("allowed_origins").eq("id", s.id).eq("workspace_id", ctx.workspace.id).single()) as { allowed_origins: string[] };
  const domain = (w.allowed_origins[0] ?? "").replace(/^https?:\/\//, "");
  const T = (k: string) => t(ctx.locale, k);
  const tabs = [
    { href: "", label: T("settings.site.tab.basic") },
    { href: "/design", label: T("settings.site.tab.design") },
    { href: "/conversation", label: T("settings.site.tab.conversation") },
    { href: "/notifications", label: T("settings.site.tab.notifications") },
    { href: "/install", label: T("settings.site.tab.install") },
  ];
  return (
    <>
      <header className="q-head" style={{ paddingBottom: 20 }}>
        <div style={{ display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
          <span className="q-sitelogo" aria-hidden="true">{s.icon ? <img src={s.icon} alt="" /> : (s.name.trim()[0] ?? "?").toUpperCase()}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><h1>{s.name}</h1>{domain && (
            <a className="q-site-link" href={`https://${domain}`} target="_blank" rel="noopener noreferrer">{domain}
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
            </a>
          )}</div>
        </div>
      </header>
      <SiteTabs base={`/console/${ws}/settings/sites/${site}`} tabs={tabs} ariaLabel={T("settings.site.tabsLabel")} />
      {children}
    </>
  );
}
