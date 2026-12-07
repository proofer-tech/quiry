import { notFound } from "next/navigation";
import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { recentDeliveries } from "@/lib/notify/webhook-admin";
import { servicesOn } from "@/lib/services-on";
import WebhookForm, { NEW_STATE, type DeliveryItem, type WebhookState } from "../WebhookForm";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.notifications", true);

export default async function EditWebhook({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/notifications/webhooks/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const a = must(await db().from("channel_adapters").select("name,config,widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").maybeSingle()) as { name: string; config: Record<string, unknown>; widget_id: string | null } | null;
  // 모든 사이트 공통(widget_id 없음) 웹훅만, 그 범위 권한이 있을 때 연다
  if (!a || a.widget_id || !(await canSite(ctx, "notification.adapter.manage", null))) notFound();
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
  return <WebhookForm formOn={servicesOn(ctx.workspace.settings).form} sendOn={servicesOn(ctx.workspace.settings).send} locale={ctx.locale} ws={ws} site={null} siteId={null} id={id} initial={initial} deliveries={deliveries} />;
}
