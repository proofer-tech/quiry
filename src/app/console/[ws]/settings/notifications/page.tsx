import Link from "next/link";
import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { appFromUrl, withApp } from "@/lib/settings-apps";
import { settingsCtx } from "@/lib/settings";
import { canSite } from "@/lib/site-scope";
import { t, type Locale } from "@/lib/i18n";
import AdapterSwitch from "@/components/console/AdapterSwitch";
import PartnerDialog from "@/components/console/PartnerDialog";
import { removeWsWebhook, saveWsNotify } from "./actions";
import MyInquiryNotify from "./MyInquiryNotify";
import { MailForm, TimingForm } from "../s/[site]/notifications/NotifyForms";

export const dynamic = "force-dynamic";

const KIND = { email: "settings.notifications.kind.email", web_push: "settings.notifications.kind.webPush", webhook: "settings.notifications.kind.webhook", sms: "settings.notifications.kind.sms" } as Record<string, string>;
const AUD = { operator: "settings.nav.members", contact: "settings.notifications.audience.contact" } as Record<string, string>;
const WHEN = { operator: "settings.notifications.when.operator", contact: "settings.notifications.when.contact" } as Record<string, string>;
// DB 에 한국어로 시드된 기본 어댑터 이름은 표시할 때 키로 바꾼다. 멤버가 지은 이름은 그대로 둔다
const SEEDED = new Map(["notify.adapterName.customerEmail", "notify.adapterName.customerSms", "notify.adapterName.memberBrowser", "notify.adapterName.memberEmail", "notify.adapter.webhook"].map((k) => [t("ko", k), k]));
const adapterName = (L: Locale, name: string) => { const k = SEEDED.get(name); return k ? t(L, k) : name; };

type Adapter = { id: string; name: string; kind: string; audience: string; enabled: boolean; widget_id: string | null };

export const generateMetadata = consoleTitle("settings.nav.notifications", true);

// 워크스페이스 > 알림: 모든 사이트의 기본값(알림 간격, 알림 메일)과 모든 사이트에 보내는 알림. 권한이 없으면 읽기만 한다.
export default async function WsNotifications({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ lock?: string; app?: string; m?: string }> }) {
  const { ws } = await params;
  const { lock, app: q, m } = await searchParams;
  const app = appFromUrl("", q);
  const ctx = await settingsCtx(ws, undefined, "settings/notifications");
  const L = ctx.locale;
  const canRules = ctx.can("workspace.settings"), canAdapters = await canSite(ctx, "notification.adapter.manage", null);
  const w = must(await db().from("workspaces").select("notify_operator,notify_contact,mail_from_name,mail_reply_to").eq("id", ctx.workspace.id).single()) as
    { notify_operator: { debounceSec: number }; notify_contact: { channels: string[]; delaySec: number; minIntervalSec: number; activeWindowSec: number }; mail_from_name: string | null; mail_reply_to: string | null };
  // 모든 사이트 공통(widget_id null) 채널만. 사이트 전용 채널은 각 사이트 알림 탭에서 본다
  const adapters = must(await db().from("channel_adapters").select("id,name,kind,audience,enabled,widget_id").eq("workspace_id", ctx.workspace.id)
    .is("widget_id", null).order("created_at")) as Adapter[];
  async function save(body: Record<string, unknown>) {
    "use server";
    return saveWsNotify(ws, body);
  }
  return (
    <>
      {m && <p className="q-flash" role="status">{m}</p>}
      <MyInquiryNotify ws={ws} ctx={ctx} L={L} />
      <TimingForm key="t" ws={ws} siteId="" contact={w.notify_contact} debounceSec={w.notify_operator.debounceSec} manage={canRules} locale={L} action={save} />
      <section className="q-sec">
        <h2>{t(L, "settings.notifications.outgoing")}</h2>
        <div className="q-table-wrap">
          <table className="q-table" style={{ minWidth: 760 }}>
            <thead><tr><th>{t(L, "common.name")}</th><th>{t(L, "settings.notifications.colWhen")}</th><th>{t(L, "settings.notifications.colRecipients")}</th><th>{t(L, "settings.notifications.colMethod")}</th><th>{t(L, "settings.notifications.colEnabled")}</th><th><span className="sr-only">{t(L, "settings.notifications.colActions")}</span></th></tr></thead>
            <tbody>
              {adapters.filter((a) => a.kind !== "webhook").map((a) => (
                <tr key={a.id}>
                  <td><b>{adapterName(L, a.name)}</b></td>
                  <td>{t(L, WHEN[a.audience])}</td>
                  <td>{t(L, AUD[a.audience])}</td>
                  <td>{KIND[a.kind] ? t(L, KIND[a.kind]) : a.kind}{a.kind === "sms" && <> <span className="q-chip memo">{t(L, "settings.notifications.comingSoon")}</span></>}</td>
                  <td><AdapterSwitch locale={L} ws={ws} id={a.id} name={adapterName(L, a.name)} enabled={a.enabled && a.kind !== "sms"} locked={a.kind === "sms" || !canAdapters} /></td>
                  <td><div className="q-actions" style={{ justifyContent: "flex-end" }}>
                    {a.kind === "webhook" && canAdapters && <Link className="q-btn outline xs" href={withApp(`/console/${ws}/settings/notifications/webhooks/${a.id}`, app)}>{t(L, "common.edit")}</Link>}
                    {a.kind === "webhook" && canAdapters && <form action={removeWsWebhook.bind(null, ws, a.id)}><button className="q-btn danger xs">{t(L, "common.delete")}</button></form>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="q-muted">{t(L, "settings.notifications.webhookMoved")} <Link className="q-link" href={withApp(`/console/${ws}/settings/webhooks`, app)}>{t(L, "settings.nav.webhooks")}</Link></p>
      </section>
      <MailForm key="m" ws={ws} siteId="" fromName={w.mail_from_name ?? ""} replyTo={w.mail_reply_to ?? ""} manage={canRules} locale={L} action={save} />
      {lock === "webhook" && <PartnerDialog locale={L} kind="webhook" closeHref={withApp(`/console/${ws}/settings/notifications`, app)} />}
    </>
  );
}
