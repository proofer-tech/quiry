import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import WebhookForm, { NEW_STATE } from "../WebhookForm";

export const dynamic = "force-dynamic";

// 모든 사이트에 보내는 웹훅(widget_id 없음) 추가
export default async function NewWebhook({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/notifications/webhooks/new`);
  if (!(await canSite(ctx, "notification.adapter.manage", null))) notFound();
  return <WebhookForm locale={ctx.locale} ws={ws} site={null} siteId={null} id={null} initial={NEW_STATE} deliveries={[]} />;
}
