import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

// 워크스페이스 기본값 화면 자리. 내용은 다른 티켓이 채운다
export default async function Page({ params }: { params: Promise<{ ws: string }> }) {
  const ctx = await settingsCtx((await params).ws, "workspace.settings", "settings/notifications");
  return <header className="q-head"><div><h1>{t(ctx.locale, "settings.nav.notifications")}</h1></div></header>;
}
