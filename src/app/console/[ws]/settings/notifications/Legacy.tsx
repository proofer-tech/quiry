import Link from "next/link";
import { t, type Locale } from "@/lib/i18n";
import { requireAccount } from "@/lib/console-auth";
import { readSettings } from "@/lib/notify/core";
import { OPERATOR_TYPES, ensureDefaultSubscriptions, listAdapters, mySubscriptions } from "@/lib/notify/subscriptions";
import { deviceLabel } from "@/components/console/fmt";
import AdapterSwitch from "@/components/console/AdapterSwitch";
import PushSubscribeButton from "@/components/notify/PushSubscribeButton";
import {
  removeSubscription, removeWebhook, saveEmailSubscription, saveRules, sendTest,
  updateSubscriptionTypes,
} from "./actions";

export const dynamic = "force-dynamic";

const KIND = { email: "settings.notifications.kind.email", web_push: "settings.notifications.kind.webPush", webhook: "settings.notifications.kind.webhook", sms: "settings.notifications.kind.sms" } as Record<string, string>;
const AUD = { operator: "settings.nav.members", contact: "settings.notifications.audience.contact" } as Record<string, string>;
const WHEN = { operator: "settings.notifications.when.operator", contact: "settings.notifications.when.contact" } as Record<string, string>;
// DB 에 한국어로 시드된 기본 어댑터 이름은 표시할 때 키로 바꾼다. 멤버가 지은 이름은 그대로 둔다
const SEEDED = new Map(["notify.adapterName.customerEmail", "notify.adapterName.customerSms", "notify.adapterName.memberBrowser", "notify.adapterName.memberEmail", "notify.adapter.webhook"].map((k) => [t("ko", k), k]));
const adapterName = (L: Locale, name: string) => { const k = SEEDED.get(name); return k ? t(L, k) : name; };

function Types({ selected, L, prefix = "type" }: { selected: string[]; L: Locale; prefix?: string }) {
  return (
    <span className="q-frow-ctl" role="group" aria-label={t(L, "settings.notifications.typesAria")}>
      {OPERATOR_TYPES.map((o) => (
        <label key={o.key} className="q-check"><input type="checkbox" name={`${prefix}:${o.key}`} defaultChecked={selected.includes(o.key)} /> {t(L, o.labelKey)}</label>
      ))}
    </span>
  );
}

// 알림 설정. 알림은 이벤트가 만들고, 여기서는 어디로 어떻게 받을지만 정한다
export default async function NotificationSettings({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ m?: string }> }) {
  const { ws } = await params;
  const { m } = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/notifications`);
  const L = ctx.locale;
  const canRules = ctx.can("notification.rule.manage");
  const canAdapters = ctx.can("notification.adapter.manage");
  const canSelf = ctx.can("notification.subscribe.self");
  if (canSelf) await ensureDefaultSubscriptions(ctx.workspace.id, ctx.account);

  const [adapters, subs] = await Promise.all([listAdapters(ctx.workspace.id), mySubscriptions(ctx.workspace.id, ctx.account.id)]);
  const s = readSettings(ctx.workspace.settings);
  const byId = new Map(adapters.map((a) => [a.id, a]));
  const emailAdapter = adapters.find((a) => a.kind === "email" && a.audience === "operator");
  const emailSub = subs.find((x) => x.adapter_id === emailAdapter?.id);
  const pushSubs = subs.filter((x) => byId.get(x.adapter_id)?.kind === "web_push");

  return (
    <>
      <header className="q-head">
        <div>
          <h1>{t(L, "settings.nav.notifications")}</h1>
        </div>
      </header>
      {m && <p className="q-flash" role="status">{m}</p>}

      {canRules && (
        <form action={saveRules.bind(null, ws)} className="q-sec">
          <h2>{t(L, "settings.notifications.defaults")}</h2>
          <div className="q-grid2">
            <label className="q-frow"><span className="lbl">{t(L, "settings.notifications.delaySec")}</span>
              <span className="q-frow-ctl"><input className="q-input q-num" type="number" name="delaySec" defaultValue={s.contact.delaySec} min={0} style={{ width: 120, textAlign: "right" }} /><span className="q-muted">{t(L, "settings.notifications.seconds")}</span></span>
            </label>
            <label className="q-frow"><span className="lbl">{t(L, "settings.notifications.minIntervalSec")}</span>
              <span className="q-frow-ctl"><input className="q-input q-num" type="number" name="minIntervalSec" defaultValue={s.contact.minIntervalSec} min={0} style={{ width: 120, textAlign: "right" }} /><span className="q-muted">{t(L, "settings.notifications.seconds")}</span></span>
            </label>
            <label className="q-frow"><span className="lbl">{t(L, "settings.notifications.activeWindowSec")}</span>
              <span className="q-frow-ctl"><input className="q-input q-num" type="number" name="activeWindowSec" defaultValue={s.contact.activeWindowSec} min={15} style={{ width: 120, textAlign: "right" }} /><span className="q-muted">{t(L, "settings.notifications.seconds")}</span></span>
            </label>
            <label className="q-frow"><span className="lbl">{t(L, "settings.notifications.debounceSec")}</span>
              <span className="q-frow-ctl"><input className="q-input q-num" type="number" name="debounceSec" defaultValue={s.operator.debounceSec} min={0} style={{ width: 120, textAlign: "right" }} /><span className="q-muted">{t(L, "settings.notifications.seconds")}</span></span>
            </label>
          </div>
          <div className="q-frow wide"><span className="lbl">{t(L, "settings.notifications.contactChannels")}</span>
            <div className="q-frow-ctl" role="group" aria-label={t(L, "settings.notifications.contactChannels")}>
              <label className="q-check"><input type="checkbox" name="ch:email" defaultChecked={s.contact.channels.includes("email")} /> {t(L, "settings.notifications.kind.email")}</label>
              <label className="q-check"><input type="checkbox" name="ch:sms" disabled /> {t(L, "settings.notifications.kind.sms")}</label>
              <span className="q-chip memo">{t(L, "settings.notifications.comingSoon")}</span>
            </div>
          </div>
          <div className="q-actions"><button className="q-btn">{t(L, "common.save")}</button></div>
        </form>
      )}

      {canAdapters && (
        <section className="q-sec">
          <h2>{t(L, "settings.notifications.outgoing")}</h2>
          <div className="q-table-wrap">
            <table className="q-table" style={{ minWidth: 760 }}>
              <thead><tr><th>{t(L, "common.name")}</th><th>{t(L, "settings.notifications.colWhen")}</th><th>{t(L, "settings.notifications.colRecipients")}</th><th>{t(L, "settings.notifications.colMethod")}</th><th>{t(L, "settings.notifications.colEnabled")}</th><th><span className="sr-only">{t(L, "settings.notifications.colActions")}</span></th></tr></thead>
              <tbody>
                {adapters.map((a) => (
                  <tr key={a.id}>
                    <td><b>{adapterName(L, a.name)}</b></td>
                    <td>{t(L, WHEN[a.audience])}</td>
                    <td>{t(L, AUD[a.audience])}</td>
                    <td>{KIND[a.kind] ? t(L, KIND[a.kind]) : a.kind}{a.kind === "sms" && <> <span className="q-chip memo">{t(L, "settings.notifications.comingSoon")}</span></>}</td>
                    <td><AdapterSwitch locale={L} ws={ws} id={a.id} name={adapterName(L, a.name)} enabled={a.enabled && a.kind !== "sms"} locked={a.kind === "sms" || !canAdapters} /></td>
                    <td><div className="q-actions" style={{ justifyContent: "flex-end" }}>
                      {a.kind === "webhook" && <Link className="q-btn outline xs" href={`/console/${ws}/settings/notifications/webhooks/${a.id}`}>{t(L, "common.edit")}</Link>}
                      {a.kind === "webhook" && <form action={removeWebhook.bind(null, ws, a.id)}><button className="q-btn danger xs">{t(L, "common.delete")}</button></form>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="q-actions"><Link className="q-btn outline" href={`/console/${ws}/settings/notifications/webhooks/new`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{t(L, "settings.notifications.addWebhook")}</Link></div>
        </section>
      )}

      {canSelf && (
        <section className="q-sec">
          <div className="q-sech">
            <h2>{t(L, "settings.notifications.mine")}</h2>
            <PushSubscribeButton locale={L} ws={ws} vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
          </div>
          <div className="q-mlist">
            <form action={saveEmailSubscription.bind(null, ws)} className="q-mrow">
              <b>{t(L, "settings.notifications.emailNotifications")}</b>
              <span className="q-frow-ctl">
                <span className="q-mname" style={{ minWidth: 220 }}><span>{ctx.account.email}</span><Link className="q-link" href={`/console/${ws}/settings/profile`}>{t(L, "settings.notifications.changeInProfile")}</Link></span>
                <label className="q-check"><input type="checkbox" name="enabled" defaultChecked={emailSub?.enabled ?? true} /> {t(L, "settings.notifications.receive")}</label>
                <span className="q-vsep" />
                <Types selected={emailSub?.notification_types ?? OPERATOR_TYPES.map((o) => o.key)} L={L} />
              </span>
              <span className="q-actions"><button className="q-btn xs">{t(L, "common.save")}</button></span>
            </form>
            {pushSubs.map((p) => (
              <form key={p.id} action={updateSubscriptionTypes.bind(null, ws, p.id)} className="q-mrow">
                <span className="q-mname"><b>{t(L, "settings.notifications.browserNotifications")}</b><span className="q-muted">{deviceLabel((p.target as { label?: string }).label ?? null, L)}</span></span>
                <span className="q-frow-ctl">
                  <label className="q-check"><input type="checkbox" name="enabled" defaultChecked={p.enabled} /> {t(L, "settings.notifications.receive")}</label>
                  <span className="q-vsep" />
                  <Types selected={p.notification_types} L={L} />
                </span>
                <span className="q-actions"><button className="q-btn outline xs">{t(L, "common.save")}</button><button className="q-btn danger xs" formAction={removeSubscription.bind(null, ws, p.id)}>{t(L, "common.delete")}</button></span>
              </form>
            ))}
          </div>
          <form action={sendTest.bind(null, ws)} className="q-actions"><button className="q-btn outline">{t(L, "settings.notifications.sendTest")}</button></form>
        </section>
      )}

      {!canRules && !canAdapters && !canSelf && <p className="q-muted">{t(L, "settings.notifications.noPermission")}</p>}
    </>
  );
}
