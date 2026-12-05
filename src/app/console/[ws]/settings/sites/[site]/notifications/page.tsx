import Link from "next/link";
import { siteSettingsTitle } from "@/lib/console-title";
import { notFound } from "next/navigation";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { visibleSites } from "@/lib/settings/sites";
import { t, type Locale } from "@/lib/i18n";
import AdapterSwitch from "@/components/console/AdapterSwitch";
import PartnerDialog from "@/components/console/PartnerDialog";
import { removeWebhook } from "../../../notifications/actions";
import { effectiveSite, WS_DEFAULT_COLS, type SiteRow } from "@/lib/site-view";
import { MailForm, TimingForm } from "./NotifyForms";

export const dynamic = "force-dynamic";

const KIND = { email: "settings.notifications.kind.email", web_push: "settings.notifications.kind.webPush", webhook: "settings.notifications.kind.webhook", sms: "settings.notifications.kind.sms" } as Record<string, string>;
const AUD = { operator: "settings.nav.members", contact: "settings.notifications.audience.contact" } as Record<string, string>;
const WHEN = { operator: "settings.notifications.when.operator", contact: "settings.notifications.when.contact" } as Record<string, string>;
// DB 에 한국어로 시드된 기본 어댑터 이름은 표시할 때 키로 바꾼다. 멤버가 지은 이름은 그대로 둔다
const SEEDED = new Map(["notify.adapterName.customerEmail", "notify.adapterName.customerSms", "notify.adapterName.memberBrowser", "notify.adapterName.memberEmail", "notify.adapter.webhook"].map((k) => [t("ko", k), k]));
const adapterName = (L: Locale, name: string) => { const k = SEEDED.get(name); return k ? t(L, k) : name; };

type Adapter = { id: string; name: string; kind: string; audience: string; enabled: boolean; widget_id: string | null };

export const generateMetadata = siteSettingsTitle("settings.site.tab.notifications");

// 사이트 > 알림: 시간 기본값, 고객에게 보내는 방법, 보내는 알림 표, 알림 메일. 알림 권한이 없으면 읽기만 한다.
export default async function SiteNotifications({ params, searchParams }: { params: Promise<{ ws: string; site: string }>; searchParams: Promise<{ lock?: string }> }) {
  const { ws, site } = await params;
  const { lock } = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/sites/${site}/notifications`);
  const s = (await visibleSites(ctx)).find((x) => x.key === site);
  if (!s) notFound();
  const L = ctx.locale;
  const [canRules, canAdapters, canSiteManage] = await Promise.all([canSite(ctx, "notification.rule.manage", s.id), canSite(ctx, "notification.adapter.manage", s.id), canSite(ctx, "site.manage", s.id)]);
  // 같게인 섹션은 워크스페이스 값을 보여 준다(잠긴 채로)
  const raw = must(await db().from("widgets").select("notify_operator,notify_contact,mail_from_name,mail_reply_to,overrides").eq("id", s.id).eq("workspace_id", ctx.workspace.id).single()) as unknown as SiteRow;
  const wsRow = must(await db().from("workspaces").select(WS_DEFAULT_COLS).eq("id", ctx.workspace.id).single());
  const own = new Set(raw.overrides ?? []);
  const inh = (section: "timing" | "mail") => ({ section, own: own.has(section), locked: !canSiteManage, wsHref: `/console/${ws}/settings/notifications` });
  const w = effectiveSite(wsRow as never, raw) as unknown as
    { notify_operator: { debounceSec: number }; notify_contact: { channels: string[]; delaySec: number; minIntervalSec: number; activeWindowSec: number }; mail_from_name: string | null; mail_reply_to: string | null };
  // 이 사이트 전용 채널과 모든 사이트 공통(widget_id null) 채널. 다른 사이트 전용은 보이지 않는다
  const adapters = must(await db().from("channel_adapters").select("id,name,kind,audience,enabled,widget_id").eq("workspace_id", ctx.workspace.id)
    .or(`widget_id.is.null,widget_id.eq.${s.id}`).order("created_at")) as Adapter[];
  return (
    <>
      <TimingForm key={`t${s.id}${own.has("timing")}`} ws={ws} siteId={s.id} contact={w.notify_contact} debounceSec={w.notify_operator.debounceSec} manage={canRules} locale={L} inh={inh("timing")} />
      <section className="q-sec">
        <h2>{t(L, "settings.notifications.outgoing")}</h2>
        <div className="q-table-wrap">
          <table className="q-table" style={{ minWidth: 760 }}>
            <thead><tr><th>{t(L, "common.name")}</th><th>{t(L, "settings.notifications.colWhen")}</th><th>{t(L, "settings.notifications.colRecipients")}</th><th>{t(L, "settings.notifications.colMethod")}</th><th>{t(L, "settings.notifications.colEnabled")}</th><th><span className="sr-only">{t(L, "settings.notifications.colActions")}</span></th></tr></thead>
            <tbody>
              {adapters.map((a) => (
                <tr key={a.id}>
                  <td><span className="q-actions" style={{ gap: 8, flexWrap: "nowrap" }}><b>{adapterName(L, a.name)}</b>{a.widget_id ? <span className="q-chip brand">{t(L, "settings.site.notify.chipSite")}</span> : <Link className="q-chip" href={`/console/${ws}/settings/notifications`}>{t(L, "settings.site.notify.chipWs")}</Link>}</span></td>
                  <td>{t(L, WHEN[a.audience])}</td>
                  <td>{t(L, AUD[a.audience])}</td>
                  <td>{KIND[a.kind] ? t(L, KIND[a.kind]) : a.kind}{a.kind === "sms" && <> <span className="q-chip memo">{t(L, "settings.notifications.comingSoon")}</span></>}</td>
                  <td><AdapterSwitch locale={L} ws={ws} id={a.id} name={adapterName(L, a.name)} enabled={a.enabled && a.kind !== "sms"} locked={a.kind === "sms" || !canAdapters} /></td>
                  <td><div className="q-actions" style={{ justifyContent: "flex-end" }}>
                    {a.kind === "webhook" && a.widget_id && canAdapters && <Link className="q-btn outline xs" href={`/console/${ws}/settings/sites/${site}/notifications/webhooks/${a.id}`}>{t(L, "common.edit")}</Link>}
                    {a.kind === "webhook" && a.widget_id && canAdapters && <form action={removeWebhook.bind(null, ws, a.id, site)}><button className="q-btn danger xs">{t(L, "common.delete")}</button></form>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canAdapters && <div className="q-actions"><Link className="q-btn outline" href={`/console/${ws}/settings/sites/${site}/notifications/webhooks/new`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{t(L, "settings.notifications.addWebhook")}</Link></div>}
      </section>
      <MailForm key={`m${s.id}${own.has("mail")}`} ws={ws} siteId={s.id} fromName={w.mail_from_name ?? ""} replyTo={w.mail_reply_to ?? ""} manage={canRules} locale={L} inh={inh("mail")} />
      {lock === "webhook" && <PartnerDialog locale={L} kind="webhook" closeHref={`/console/${ws}/settings/sites/${site}/notifications`} />}
    </>
  );
}
