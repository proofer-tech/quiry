import Link from "next/link";
import { consoleTitle } from "@/lib/console-title";
import { profileUrl } from "@/lib/base-url";
import { withApp } from "@/lib/settings-apps";
import { settingsCtx } from "@/lib/settings";
import { t, type Locale } from "@/lib/i18n";
import { ensureDefaultSubscriptions, listAdapters, mySubscriptions } from "@/lib/notify/subscriptions";
import { deviceLabel } from "@/components/console/fmt";
import PushSubscribeButton from "@/components/notify/PushSubscribeButton";
import { removeSubscription, saveEmailSubscription, sendTest, updateSubscriptionTypes } from "../../notifications/actions";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.myNotifications", true);

// 내 계정 > 내 알림. 받는 방법(이메일, 브라우저 기기, 시험 알림)만. 받을 사이트와 알림은 문의 설정 알림 맨 위
export default async function MyNotifications({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ m?: string; app?: string }> }) {
  const { ws } = await params;
  const { m } = await searchParams;
  const ctx = await settingsCtx(ws, undefined, "settings/me/notifications");
  const L = ctx.locale;
  const canSelf = ctx.can("notification.subscribe.self");
  if (canSelf) await ensureDefaultSubscriptions(ctx.workspace.id, ctx.account);

  const [adapters, subs] = await Promise.all([
    listAdapters(ctx.workspace.id),
    mySubscriptions(ctx.workspace.id, ctx.account.id),
  ]);
  const byId = new Map(adapters.map((a) => [a.id, a]));
  const emailAdapter = adapters.find((a) => a.kind === "email" && a.audience === "operator");
  const emailSub = subs.find((x) => x.adapter_id === emailAdapter?.id);
  const pushSubs = subs.filter((x) => byId.get(x.adapter_id)?.kind === "web_push");

  return (
    <>
      <header className="q-head" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}><h1>{t(L, "settings.nav.myNotifications")}</h1><p className="q-muted">{t(L, "settings.notifications.myHead")} <Link className="q-link" href={withApp(`/console/${ws}/settings/notifications`, "inquiry")}>{t(L, "settings.notifications.myHeadLink")}</Link>{t(L, "settings.notifications.myHeadEnd")}</p></header>
      {m && <p className="q-flash" role="status">{m}</p>}
      {!canSelf ? <p className="q-muted">{t(L, "settings.notifications.noPermission")}</p> : (
        <>
          <section className="q-sec first">
            <div className="q-sech">
              <h2>{t(L, "settings.notifications.methods")}</h2>
              <PushSubscribeButton locale={L} ws={ws} vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
            </div>
            <div className="q-mlist">
              <form action={saveEmailSubscription.bind(null, ws)} className="q-mrow">
                <b>{t(L, "settings.notifications.emailNotifications")}</b>
                <span className="q-frow-ctl">
                  <span className="q-mname" style={{ minWidth: 220 }}><span>{ctx.account.email}</span><Link className="q-link" href={profileUrl(ws)}>{t(L, "settings.notifications.changeInProfile")}</Link></span>
                  <label className="q-check"><input type="checkbox" name="enabled" defaultChecked={emailSub?.enabled ?? true} /> {t(L, "settings.notifications.receive")}</label>
                </span>
                <span className="q-actions"><button className="q-btn xs">{t(L, "common.save")}</button></span>
              </form>
              {pushSubs.map((p) => (
                <form key={p.id} action={updateSubscriptionTypes.bind(null, ws, p.id)} className="q-mrow">
                  <span className="q-mname"><b>{t(L, "settings.notifications.browserNotifications")}</b><span className="q-muted">{deviceLabel((p.target as { label?: string }).label ?? null, L)}</span></span>
                  <span className="q-frow-ctl">
                    <label className="q-check"><input type="checkbox" name="enabled" defaultChecked={p.enabled} /> {t(L, "settings.notifications.receive")}</label>
                  </span>
                  <span className="q-actions"><button className="q-btn outline xs">{t(L, "common.save")}</button><button className="q-btn danger xs" formAction={removeSubscription.bind(null, ws, p.id)}>{t(L, "common.delete")}</button></span>
                </form>
              ))}
            </div>
            <form action={sendTest.bind(null, ws)} className="q-actions"><button className="q-btn outline">{t(L, "settings.notifications.sendTest")}</button></form>
          </section>
        </>
      )}
    </>
  );
}
