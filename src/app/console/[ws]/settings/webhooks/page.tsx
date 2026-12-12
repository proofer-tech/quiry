import { consoleTitle } from "@/lib/console-title";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import PlaceHolder from "../PlaceHolder";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.nav.webhooks", true);

export default async function Webhooks({ params }: { params: Promise<{ ws: string }> }) {
  const ctx = await settingsCtx((await params).ws, "webhooks.settings", "settings/webhooks");
  return <PlaceHolder L={ctx.locale} title={t(ctx.locale, "settings.nav.webhooks")} />;
}
