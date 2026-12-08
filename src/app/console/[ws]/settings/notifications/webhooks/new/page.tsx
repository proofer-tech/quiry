import { notFound, redirect } from "next/navigation";
import { consoleTitle } from "@/lib/console-title";
import { webhookAddBlocked } from "@/lib/notify/webhook-admin";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { servicesOn } from "@/lib/services-on";
import WebhookForm, { NEW_STATE } from "../WebhookForm";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.notifications", true);

// 모든 사이트에 보내는 웹훅(widget_id 없음) 추가
export default async function NewWebhook({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/notifications/webhooks/new`);
  if (!(await canSite(ctx, "notification.adapter.manage", null))) notFound();
  if (await webhookAddBlocked(ctx.workspace.id)) redirect(`/console/${ws}/settings/notifications?lock=webhook`); // Free 한도: 편집 화면 대신 안내 창
  return <WebhookForm formOn={servicesOn(ctx.workspace.settings).form} sendOn={servicesOn(ctx.workspace.settings).send} locale={ctx.locale} ws={ws} site={null} siteId={null} id={null} initial={NEW_STATE} deliveries={[]} />;
}
