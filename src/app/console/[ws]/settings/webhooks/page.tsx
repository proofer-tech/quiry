import Link from "next/link";
import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { canSite } from "@/lib/site-scope";
import { visibleSites } from "@/lib/settings/sites";
import { t } from "@/lib/i18n";
import { eventsByApp } from "@/lib/webhook-events";
import AdapterSwitch from "@/components/console/AdapterSwitch";
import PartnerDialog from "@/components/console/PartnerDialog";
import { removeAnyWebhook } from "../notifications/actions";
import { planLimit } from "@/lib/plan-table";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.nav.webhooks", true);

type Row = { id: string; name: string; enabled: boolean; widget_id: string | null; config: { preset?: string; url?: string; events?: string[] } };
const PRESET: Record<string, string> = { slack: "Slack", discord: "Discord", teams: "Microsoft Teams", google_chat: "Google Chat" };
const host = (u?: string) => { try { return new URL(u ?? "").host; } catch { return ""; } };

// 전체 설정 > 웹훅: 모든 사이트에 보내는 웹훅과 사이트 전용 웹훅을 한 목록에서 본다(시안 SettingsWebhooks)
export default async function Webhooks({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ lock?: string }> }) {
  const { ws } = await params;
  const { lock } = await searchParams;
  const ctx = await settingsCtx(ws, undefined, "settings/webhooks");
  const L = ctx.locale, T = (k: string) => t(L, k);
  const sites = await visibleSites(ctx);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const all = must(await db().from("channel_adapters").select("id,name,enabled,widget_id,config").eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").order("created_at")) as Row[];
  // 보이는 사이트의 웹훅과 모든 사이트 웹훅만
  const rows = all.filter((r) => !r.widget_id || siteName.has(r.widget_id));
  const can = new Map<string | null, boolean>();
  for (const k of new Set(rows.map((r) => r.widget_id))) can.set(k, await canSite(ctx, "notification.adapter.manage", k));
  const canAdd = (await canSite(ctx, "notification.adapter.manage", null)) || (await Promise.all(sites.map((s) => canSite(ctx, "notification.adapter.manage", s.id)))).some(Boolean);
  return (
    <>
      <header className="q-head"><div><h1>{T("settings.nav.webhooks")}</h1><p className="q-muted">{T("settings.webhooks.lead")}</p></div></header>
      <section className="q-sec first">
      <div className="q-table-wrap">
        <table className="q-table" style={{ minWidth: 860 }}>
          <thead><tr><th>{T("common.name")}</th><th>{T("settings.webhooks.colWhen")}</th><th>{T("settings.webhooks.site")}</th><th>{T("settings.webhooks.colTo")}</th><th>{T("settings.notifications.colEnabled")}</th><th><span className="sr-only">{T("settings.webhooks.colActions")}</span></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="q-muted">{T("settings.webhooks.empty")}</td></tr>}
            {rows.map((r) => {
              const manage = can.get(r.widget_id) === true;
              return (
                <tr key={r.id}>
                  <td><b>{r.name}</b></td>
                  <td>{eventsByApp(r.config.events ?? []).map((g) => (
                    <span key={g.app} style={{ display: "flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: g.color }} />{T(g.label)}: {g.events.map((e) => T(e.label)).join(", ")}</span>
                  ))}</td>
                  <td>{r.widget_id ? siteName.get(r.widget_id) : T("settings.webhooks.allSites")}</td>
                  <td>{PRESET[r.config.preset ?? ""] ?? host(r.config.url)}</td>
                  <td><AdapterSwitch locale={L} ws={ws} id={r.id} name={r.name} enabled={r.enabled} locked={!manage} /></td>
                  <td><div className="q-actions" style={{ justifyContent: "flex-end" }}>
                    {manage && <Link className="q-btn outline xs" href={`/console/${ws}/settings/webhooks/${r.id}`}>{T("common.edit")}</Link>}
                    {manage && <form action={removeAnyWebhook.bind(null, ws, r.id)}><button className="q-btn danger xs">{T("common.delete")}</button></form>}
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canAdd && <div className="q-actions"><Link className="q-btn outline" href={`/console/${ws}/settings/webhooks/new`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{T("settings.notifications.addWebhook")}</Link></div>}
      <p className="q-muted">{T(planLimit(ctx.workspace, "webhook_limit") === null ? "settings.webhooks.limitNotePartner" : "settings.webhooks.limitNote")}</p>
      {lock === "webhook" && <PartnerDialog locale={L} kind="webhook" closeHref={`/console/${ws}/settings/webhooks`} />}
      </section>
    </>
  );
}
