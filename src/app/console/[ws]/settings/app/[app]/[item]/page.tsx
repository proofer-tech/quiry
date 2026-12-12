import { notFound } from "next/navigation";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { APP_ITEMS, isSettingsApp } from "@/lib/settings-apps";
import PlaceHolder from "../../../PlaceHolder";

export const dynamic = "force-dynamic";

// 고객, 폼, 센드 설정 화면 자리. 본문은 앱마다 하위 티켓이 채운다
export default async function AppSetting({ params }: { params: Promise<{ ws: string; app: string; item: string }> }) {
  const { ws, app, item } = await params;
  const entry = isSettingsApp(app) ? APP_ITEMS[app].find((i) => i.href === `/app/${app}/${item}`) : undefined;
  if (!entry) notFound();
  const ctx = await settingsCtx(ws, entry.perm ?? undefined, `settings/app/${app}/${item}`);
  return <PlaceHolder L={ctx.locale} title={t(ctx.locale, entry.label)} />;
}
