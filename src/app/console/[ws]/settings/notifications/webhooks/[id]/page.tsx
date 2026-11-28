import { notFound } from "next/navigation";
import { db, must } from "@/lib/db";
import { requireAccount, requirePermission } from "@/lib/console-auth";
import { recentDeliveries } from "@/lib/notify/webhook-admin";
import WebhookForm, { NEW_STATE, type DeliveryItem, type WebhookState } from "../WebhookForm";

export const dynamic = "force-dynamic";

export default async function EditWebhook({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/notifications/webhooks/${id}`);
  await requirePermission(ctx, "notification.adapter.manage");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const a = must(await db().from("channel_adapters").select("name,config").eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").maybeSingle()) as { name: string; config: Record<string, unknown> } | null;
  if (!a) notFound();
  // 비밀값은 화면에 싣지 않는다(보기 버튼이 서버에서 따로 받는다). body 가 없는 옛 설정은 예전 고정 JSON 모양을 JSON 본문으로 보여 준다.
  const c = a.config as Partial<WebhookState> & { url?: string };
  const legacy = !c.body && (c.preset ?? "custom") === "custom";
  const initial: WebhookState = {
    ...NEW_STATE, ...c, name: a.name, url: String(c.url ?? ""), preset: c.preset ?? "custom",
    body: legacy
      ? { ...NEW_STATE.body, json: '{\n  "type": "{{event}}",\n  "title": "{{title}}",\n  "lines": "{{lines}}",\n  "url": "{{url}}",\n  "sent_at": "{{sent_at}}"\n}' }
      : { ...NEW_STATE.body, ...c.body },
  };
  // 기록 열(마이그레이션 20261129010000)이 아직 없으면 목록만 비운다
  const deliveries = (await recentDeliveries(ctx.workspace.id, id).catch(() => [])) as DeliveryItem[];
  return <WebhookForm locale={ctx.locale} ws={ws} id={id} initial={initial} deliveries={deliveries} />;
}
