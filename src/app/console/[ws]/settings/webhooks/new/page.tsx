import { notFound, redirect } from "next/navigation";
import { consoleTitle } from "@/lib/console-title";
import { webhookAddBlocked } from "@/lib/notify/webhook-admin";
import { settingsCtx } from "@/lib/settings";
import { canSite } from "@/lib/site-scope";
import { visibleSites } from "@/lib/settings/sites";
import { visibleWebhookApps } from "@/lib/webhook-events";
import WebhookForm, { NEW_STATE } from "../WebhookForm";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.nav.webhooks", true);

export default async function NewWebhook({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/webhooks/new");
  const sites = (await visibleSites(ctx)).map((s) => ({ id: s.id, name: s.name }));
  const okSites = (await Promise.all(sites.map(async (s) => ((await canSite(ctx, "notification.adapter.manage", s.id)) ? s : null)))).filter((s) => s !== null);
  const all = await canSite(ctx, "notification.adapter.manage", null);
  if (!all && !okSites.length) notFound();
  if (await webhookAddBlocked(ctx.workspace.id)) redirect(`/console/${ws}/settings/webhooks?lock=webhook`); // Free 한도: 편집 화면 대신 안내 창
  return <WebhookForm apps={visibleWebhookApps(ctx.workspace.settings)} sites={okSites} initialSiteId={all ? null : okSites[0].id} locale={ctx.locale} ws={ws} id={null} initial={NEW_STATE} deliveries={[]} />;
}
