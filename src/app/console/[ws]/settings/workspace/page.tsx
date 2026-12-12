import { consoleTitle } from "@/lib/console-title";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import PlaceHolder from "../PlaceHolder";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.nav.workspace", true);

export default async function Workspace({ params }: { params: Promise<{ ws: string }> }) {
  const ctx = await settingsCtx((await params).ws, "workspace.settings", "settings/workspace");
  return <PlaceHolder L={ctx.locale} title={t(ctx.locale, "settings.nav.workspace")} />;
}
