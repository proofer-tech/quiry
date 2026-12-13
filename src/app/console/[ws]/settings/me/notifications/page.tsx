import Link from "next/link";
import { consoleTitle } from "@/lib/console-title";
import { appFromUrl, withApp } from "@/lib/settings-apps";
import { settingsCtx } from "@/lib/settings";
import { t, type Locale } from "@/lib/i18n";
import { db, must } from "@/lib/db";
import { accountSiteIds } from "@/lib/site-scope";
import { OPERATOR_TYPES, ensureDefaultSubscriptions, listAdapters, mySubscriptions } from "@/lib/notify/subscriptions";
import { deviceLabel } from "@/components/console/fmt";
import SiteIcon from "@/components/console/SiteIcon";
import PushSubscribeButton from "@/components/notify/PushSubscribeButton";
import { removeSubscription, saveEmailSubscription, saveNotifySites, updateSubscriptionTypes } from "../../notifications/actions";

export const dynamic = "force-dynamic";

function Types({ selected, L }: { selected: string[]; L: Locale }) {
  return (
    <span className="q-frow-ctl" role="group" aria-label={t(L, "settings.notifications.typesAria")}>
      {OPERATOR_TYPES.map((o) => (
        <label key={o.key} className="q-check"><input type="checkbox" name={`type:${o.key}`} defaultChecked={selected.includes(o.key)} /> {t(L, o.labelKey)}</label>
      ))}
    </span>
  );
}

export const generateMetadata = consoleTitle("settings.nav.myNotifications", true);

// 내 계정 > 내 알림. 받을 사이트(권한 범위 안의 사이트만)와 받는 방법(이메일, 브라우저)
export default async function MyNotifications({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ m?: string; app?: string }> }) {
  const { ws } = await params;
  const { m, app: q } = await searchParams;
  const app = appFromUrl("", q);
  const ctx = await settingsCtx(ws, undefined, "settings/me/notifications");
  const L = ctx.locale;
  const canSelf = ctx.can("notification.subscribe.self");
  if (canSelf) await ensureDefaultSubscriptions(ctx.workspace.id, ctx.account);

  const scope = new Set(await accountSiteIds(ctx, ["conversation.read.all", "conversation.read.assigned"]));
  const [rows, muted, adapters, subs] = await Promise.all([
    must(await db().from("widgets").select("id,name,display_name,favicon,favicon_url").eq("workspace_id", ctx.workspace.id).order("created_at")) as { id: string; name: string; display_name: string | null; favicon: string | null; favicon_url: string | null }[],
    must(await db().from("notify_site_prefs").select("widget_id").eq("workspace_id", ctx.workspace.id).eq("account_id", ctx.account.id).eq("muted", true)) as { widget_id: string }[],
    listAdapters(ctx.workspace.id),
    mySubscriptions(ctx.workspace.id, ctx.account.id),
  ]);
  const off = new Set(muted.map((x) => x.widget_id));
  const sites = rows.filter((r) => scope.has(r.id));
  const byId = new Map(adapters.map((a) => [a.id, a]));
  const emailAdapter = adapters.find((a) => a.kind === "email" && a.audience === "operator");
  const emailSub = subs.find((x) => x.adapter_id === emailAdapter?.id);
  const pushSubs = subs.filter((x) => byId.get(x.adapter_id)?.kind === "web_push");

  return (
    <>
      <header className="q-head"><div><h1>{t(L, "settings.nav.myNotifications")}</h1></div></header>
      {m && <p className="q-flash" role="status">{m}</p>}
      {!canSelf ? <p className="q-muted">{t(L, "settings.notifications.noPermission")}</p> : (
        <>
          <form action={saveNotifySites.bind(null, ws)} className="q-sec first">
            <h2>{t(L, "settings.notifications.sites")}</h2>
            {sites.length ? (
              <div className="q-frow-ctl" role="group" aria-label={t(L, "settings.notifications.sites")} style={{ gap: 16 }}>
                {sites.map((s) => (
                  <label key={s.id} className="q-check"><input type="checkbox" name="site" value={s.id} defaultChecked={!off.has(s.id)} /> <span style={{ marginRight: 2 }}><SiteIcon src={s.favicon_url ?? s.favicon} name={s.display_name || s.name} /></span>{s.display_name || s.name}</label>
                ))}
              </div>
            ) : <p className="q-muted">{t(L, "settings.notifications.sitesNone")}</p>}
            {sites.length > 0 && <div className="q-actions"><button className="q-btn">{t(L, "common.save")}</button></div>}
          </form>
          <section className="q-sec">
            <div className="q-sech">
              <h2>{t(L, "settings.notifications.methods")}</h2>
              <PushSubscribeButton locale={L} ws={ws} vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
            </div>
            <div className="q-mlist">
              <form action={saveEmailSubscription.bind(null, ws)} className="q-mrow">
                <b>{t(L, "settings.notifications.emailNotifications")}</b>
                <span className="q-frow-ctl">
                  <span className="q-mname" style={{ minWidth: 220 }}><span>{ctx.account.email}</span><Link className="q-link" href={withApp(`/console/${ws}/settings/profile`, app)}>{t(L, "settings.notifications.changeInProfile")}</Link></span>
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
          </section>
        </>
      )}
    </>
  );
}
