import { notFound } from "next/navigation";
import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { canSite } from "@/lib/site-scope";
import { visibleSites } from "@/lib/settings/sites";
import { recentDeliveries } from "@/lib/notify/webhook-admin";
import { visibleWebhookApps, WEBHOOK_APPS, appOfEvent } from "@/lib/webhook-events";
import WebhookForm, { NEW_STATE, type DeliveryItem, type WebhookState } from "../WebhookForm";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.nav.webhooks", true);

export default async function EditWebhook({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  const ctx = await settingsCtx(ws, undefined, `settings/webhooks/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const a = must(await db().from("channel_adapters").select("name,config,widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").maybeSingle()) as { name: string; config: Record<string, unknown>; widget_id: string | null } | null;
  if (!a || !(await canSite(ctx, "notification.adapter.manage", a.widget_id))) notFound();
  const sites = (await visibleSites(ctx)).map((s) => ({ id: s.id, name: s.name }));
  if (a.widget_id && !sites.some((s) => s.id === a.widget_id)) notFound();
  const okSites = (await Promise.all(sites.map(async (s) => ((await canSite(ctx, "notification.adapter.manage", s.id)) ? s : null)))).filter((s) => s !== null);
  // 비밀값은 화면에 싣지 않는다(보기 버튼이 서버에서 따로 받는다). body 가 없는 옛 설정은 예전 고정 JSON 모양을 JSON 본문으로 보여 준다.
  const c = a.config as Partial<WebhookState> & { url?: string };
  const legacy = !c.body && (c.preset ?? "custom") === "custom";
  const initial: WebhookState = {
    ...NEW_STATE, ...c, name: a.name, url: String(c.url ?? ""), preset: c.preset ?? "custom",
    body: legacy
      ? { ...NEW_STATE.body, json: '{\n  "type": "{{event}}",\n  "title": "{{title}}",\n  "lines": "{{lines}}",\n  "url": "{{url}}",\n  "sent_at": "{{sent_at}}"\n}' }
      : { ...NEW_STATE.body, ...c.body },
  };
  // 꺼 둔 앱의 이벤트가 이미 골라져 있으면 그 앱도 보여 줘서 데이터가 숨지 않게 한다
  const have = new Set((initial.events ?? []).map(appOfEvent));
  const on = new Set(visibleWebhookApps(ctx.workspace.settings).map((x) => x.app));
  const apps = WEBHOOK_APPS.filter((x) => on.has(x.app) || have.has(x.app));
  // 기록 열(마이그레이션 20261129010000)이 아직 없으면 목록만 비운다
  const deliveries = (await recentDeliveries(ctx.workspace.id, id).catch(() => [])) as DeliveryItem[];
  return <WebhookForm apps={apps} sites={okSites} initialSiteId={a.widget_id} locale={ctx.locale} ws={ws} id={id} initial={initial} deliveries={deliveries} />;
}
