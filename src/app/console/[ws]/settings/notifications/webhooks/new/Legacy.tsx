import { requireAccount, requirePermission } from "@/lib/console-auth";
import WebhookForm, { NEW_STATE } from "../WebhookForm";

export const dynamic = "force-dynamic";

export default async function NewWebhook({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/notifications/webhooks/new`);
  await requirePermission(ctx, "notification.adapter.manage");
  return <WebhookForm locale={ctx.locale} ws={ws} id={null} initial={NEW_STATE} deliveries={[]} />;
}
