import { baseUrl } from "@/lib/base-url";
import { db, must } from "@/lib/db";
import { t, type Locale } from "@/lib/i18n";
import { accountSiteIds } from "@/lib/site-scope";
import { OPERATOR_TYPES, myEventTypes } from "@/lib/notify/subscriptions";
import type { ConsoleCtx } from "@/lib/console-auth";
import SiteIcon from "@/components/console/SiteIcon";
import { saveNotifySites } from "./actions";
import Link from "next/link";

// 문의 설정 알림 맨 위: 내가 받는 문의 알림(받을 사이트, 받을 알림). 멤버 누구나 자기 것만 고친다
export default async function MyInquiryNotify({ ws, ctx, L }: { ws: string; ctx: ConsoleCtx; L: Locale }) {
  if (!ctx.can("notification.subscribe.self")) return null;
  const scope = new Set(await accountSiteIds(ctx, ["conversation.read.all", "conversation.read.assigned"]));
  const [rows, muted, myTypes] = await Promise.all([
    must(await db().from("widgets").select("id,name,display_name,favicon,favicon_url").eq("workspace_id", ctx.workspace.id).order("created_at")) as { id: string; name: string; display_name: string | null; favicon: string | null; favicon_url: string | null }[],
    must(await db().from("notify_site_prefs").select("widget_id").eq("workspace_id", ctx.workspace.id).eq("account_id", ctx.account.id).eq("muted", true)) as { widget_id: string }[],
    myEventTypes(ctx.workspace.id, ctx.account.id),
  ]);
  const off = new Set(muted.map((x) => x.widget_id));
  const sites = rows.filter((r) => scope.has(r.id));
  return (
    <form action={saveNotifySites.bind(null, ws)} className="q-sec first">
      <input type="hidden" name="from" value="ws" />
      <h2>{t(L, "settings.notifications.inquiryMine")}</h2>
      <p className="q-muted" style={{ marginTop: -4 }}>{t(L, "settings.notifications.inquiryMineDesc")} <Link className="q-link" href={`${baseUrl()}/console/${ws}/settings/me/notifications?app=family`}>{t(L, "settings.nav.myNotifications")}</Link>{t(L, "settings.notifications.inquiryMineDescEnd")}</p>
      <div className="q-frow"><span className="lbl">{t(L, "settings.notifications.sites")}</span>
        {sites.length ? (
          <span className="q-frow-ctl" role="group" aria-label={t(L, "settings.notifications.sites")} style={{ gap: 16 }}>
            {sites.map((s) => (
              <label key={s.id} className="q-check"><input type="checkbox" name="site" value={s.id} defaultChecked={!off.has(s.id)} /> <span style={{ marginRight: 2 }}><SiteIcon src={s.favicon_url ?? s.favicon} name={s.display_name || s.name} /></span>{s.display_name || s.name}</label>
            ))}
          </span>
        ) : <span className="q-muted">{t(L, "settings.notifications.sitesNone")}</span>}
      </div>
      <div className="q-frow"><span className="lbl">{t(L, "settings.notifications.events")}</span>
        <span className="q-frow-ctl" role="group" aria-label={t(L, "settings.notifications.events")}>
          {OPERATOR_TYPES.map((o) => (
            <label key={o.key} className="q-check"><input type="checkbox" name={`type:${o.key}`} defaultChecked={myTypes.includes(o.key)} /> {t(L, o.labelKey)}</label>
          ))}
        </span>
      </div>
      <div className="q-actions"><button className="q-btn">{t(L, "common.save")}</button></div>
    </form>
  );
}
