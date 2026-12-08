import { notFound, redirect } from "next/navigation";
import { siteSettingsTitle } from "@/lib/console-title";
import { webhookAddBlocked } from "@/lib/notify/webhook-admin";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { visibleSites } from "@/lib/settings/sites";
import { servicesOn } from "@/lib/services-on";
import WebhookForm, { NEW_STATE } from "../../../../../notifications/webhooks/WebhookForm";

export const dynamic = "force-dynamic";

export const generateMetadata = siteSettingsTitle("settings.site.tab.notifications");

export default async function NewWebhook({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const { ws, site } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/sites/${site}/notifications/webhooks/new`);
  const s = (await visibleSites(ctx)).find((x) => x.key === site);
  if (!s || !(await canSite(ctx, "notification.adapter.manage", s.id))) notFound();
  if (await webhookAddBlocked(ctx.workspace.id)) redirect(`/console/${ws}/settings/sites/${site}/notifications?lock=webhook`);
  return <WebhookForm formOn={servicesOn(ctx.workspace.settings).form} sendOn={servicesOn(ctx.workspace.settings).send} locale={ctx.locale} ws={ws} site={site} siteId={s.id} id={null} initial={NEW_STATE} deliveries={[]} />;
}
