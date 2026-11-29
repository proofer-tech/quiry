import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

// 내 계정 > 내 알림. 받을 사이트와 받는 방법은 다른 티켓이 채운다(틀만 있다)
export default async function MyNotifications({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/me/notifications");
  return <header className="q-head"><div><h1>{t(ctx.locale, "settings.nav.myNotifications")}</h1></div></header>;
}
