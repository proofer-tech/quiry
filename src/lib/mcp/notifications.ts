import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { newWebhookSecret, OPERATOR_TYPES, mySubscriptions, myEventTypes, saveMyEventTypes } from "../notify/subscriptions";
import { isHttpsUrl, saveMyEmailSubscription, saveRuleSettings, sendMyTest, typesOnly } from "../notify/self-service";
import * as W from "../notify/webhook-admin";
import { isWebhookLimit } from "../notify/webhook-admin";
import { readSettings } from "../notify/core";
import { accountSiteIds } from "../site-scope";
import { t as tr } from "../i18n";
import { auditMcp, canSiteMcp, denied, json, mcpCtx, notFound, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

// 알림 설정 도구. 콘솔 settings/notifications/actions.ts 와 같은 키, 같은 사이트 범위, 같은 검증(notify/self-service, webhook-admin 공용 함수)을 쓴다.
// 속도 제한: 콘솔 테스트 발송과 웹훅 테스트에는 속도 제한이 없다(웹훅 URL 은 sendRequest 안의 safeUrl 이 SSRF 를 막는다). MCP 도 같다.
const ADAPTER = "notification.adapter.manage", RULE = "notification.rule.manage", SELF = "notification.subscribe.self";
const TYPES = OPERATOR_TYPES.map((x) => x.key) as [string, ...string[]];

// 어댑터 한 건: 이 워크스페이스 것이고 그 어댑터의 사이트에서 키가 통과해야 한다. 아니면 도구가 return 할 응답(없는 것과 같은 not_found)
async function adapterFor(t: Tok, id: string, kind?: "webhook") {
  let q = db().from("channel_adapters").select("id,widget_id").eq("id", id).eq("workspace_id", t.workspaceId);
  if (kind) q = q.eq("kind", kind);
  const a = must(await q.maybeSingle()) as { id: string; widget_id: string | null } | null;
  if (!a) return { res: notFound() };
  if (!(await canSiteMcp(t, ADAPTER, a.widget_id))) return { res: denied(ADAPTER) };
  return { a };
}
// 새 웹훅의 사이트: 이 워크스페이스의 사이트여야 하고 그 사이트에서 키가 통과해야 한다(null 은 모든 사이트 범위 그룹만)
async function newSiteOk(t: Tok, siteId: string | null) {
  if (siteId && !must(await db().from("widgets").select("id").eq("id", siteId).eq("workspace_id", t.workspaceId).maybeSingle())) return notFound();
  return (await canSiteMcp(t, ADAPTER, siteId)) ? null : denied(ADAPTER);
}

// Free 웹훅 1개 한도. 안내 문구는 콘솔 안내 창 설명과 같은 뜻이다
const limitRes = () => json({ ok: false, error: "webhook_limit", message: tr("en", "limit.webhook.body") });

const webhookConfig = z.record(z.string(), z.unknown()).describe(T("mcp.webhook.param.config"));

export function registerNotifications(server: Srv) {
  const tool = <S extends z.ZodRawShape>(name: string, i18n: string, shape: S, fn: (a: z.infer<z.ZodObject<S>>, t: Tok) => Promise<unknown>) =>
    server.registerTool(name, { title: T(`mcp.${i18n}.title`), description: T(`mcp.${i18n}.description`), inputSchema: z.object(shape) }, (async (a: z.infer<z.ZodObject<S>>, ctx: unknown) => fn(a, tokOf(ctx))) as never);

  tool("list_notification_settings", "listNotificationSettings", {}, async (_a, t) => {
    if (![RULE, ADAPTER, SELF].some((k) => t.keys.has(k))) return denied(RULE);
    const ctx = await mcpCtx(t);
    const channels = must(await db().from("channel_adapters").select("id,kind,name,audience,enabled,widget_id,config,plan_disabled_at").eq("workspace_id", t.workspaceId).order("created_at")) as { kind: string; config: Record<string, unknown>; plan_disabled_at: string | null }[];
    const mine = t.keys.has(SELF) ? await mySubscriptions(t.workspaceId, t.accountId) : [];
    return json({
      rules: readSettings(ctx.workspace.settings), types: TYPES,
      // 시크릿은 보여 주지 않는다(reveal_webhook_secret 만 연다)
      channels: channels.map(({ plan_disabled_at, ...c }) => ({ ...c, config: c.kind === "webhook" ? { url: c.config.url, events: Array.isArray(c.config.events) ? c.config.events : ["conversation.opened", "message.from_contact"] } : undefined, ...(c.kind === "webhook" ? { plan_disabled: plan_disabled_at !== null } : {}) })),
      my_subscriptions: mine, my_event_types: t.keys.has(SELF) ? await myEventTypes(t.workspaceId, t.accountId) : undefined,
    });
  });

  tool("save_notification_rules", "saveNotificationRules", {
    delaySec: z.number().min(0).max(86400).optional(), minIntervalSec: z.number().min(0).max(86400).optional(), activeWindowSec: z.number().min(15).max(600).optional(),
    channels: z.array(z.enum(["email", "sms"])).optional(), debounceSec: z.number().min(0).max(3600).optional(),
  }, async (a, t) => {
    const no = requireKey(t, RULE);
    if (no) return no;
    const ctx = await mcpCtx(t);
    await saveRuleSettings(ctx, a);
    await auditMcp(t, "workspace.settings_updated", "workspace", t.workspaceId, { keys: ["contactNotify", "operatorNotify"] });
    return json({ ok: true });
  });

  tool("set_adapter_enabled", "setAdapterEnabled", { id: z.string().uuid(), enabled: z.boolean() }, async (a, t) => {
    const no = requireKey(t, ADAPTER);
    if (no) return no;
    const g = await adapterFor(t, a.id);
    if (g.res) return g.res;
    try { must(await db().from("channel_adapters").update({ enabled: a.enabled }).eq("id", a.id).eq("workspace_id", t.workspaceId).select("id")); }
    catch (e) { if (isWebhookLimit(e)) return limitRes(); throw e; }
    await auditMcp(t, "channel_adapter.updated", "channel_adapter", a.id, { changed: ["enabled"], enabled: a.enabled });
    return json({ ok: true });
  });

  tool("add_webhook", "addWebhook", { name: z.string().max(60).optional(), url: z.string(), site_id: z.string().uuid().nullable().default(null) }, async (a, t) => {
    const no = requireKey(t, ADAPTER) ?? (await newSiteOk(t, a.site_id));
    if (no) return no;
    const url = a.url.trim();
    if (!isHttpsUrl(url)) return json({ ok: false, error: tr("en", "webhook.error.httpsOnly") });
    const name = (a.name ?? "").trim().slice(0, 60) || tr("en", "notify.adapter.webhook");
    const ins = await db().from("channel_adapters").insert({ workspace_id: t.workspaceId, kind: "webhook", name, audience: "operator", config: { url, secret: newWebhookSecret() }, widget_id: a.site_id }).select("id").single();
    if (ins.error && isWebhookLimit(Object.assign(new Error(ins.error.message), { code: ins.error.code }))) return limitRes();
    const id = (must(ins) as { id: string }).id;
    await auditMcp(t, "channel_adapter.created", "channel_adapter", id, { kind: "webhook", widget_id: a.site_id });
    return json({ ok: true, id });
  });

  tool("update_webhook_url", "updateWebhookUrl", { id: z.string().uuid(), url: z.string() }, async (a, t) => {
    const no = requireKey(t, ADAPTER);
    if (no) return no;
    const g = await adapterFor(t, a.id, "webhook");
    if (g.res) return g.res;
    const url = a.url.trim();
    if (!isHttpsUrl(url)) return json({ ok: false, error: tr("en", "webhook.error.httpsOnly") });
    const cur = must(await db().from("channel_adapters").select("config").eq("id", a.id).eq("workspace_id", t.workspaceId).eq("kind", "webhook").single()) as { config: Record<string, unknown> };
    must(await db().from("channel_adapters").update({ config: { ...cur.config, url } }).eq("id", a.id).eq("workspace_id", t.workspaceId).select("id"));
    await auditMcp(t, "channel_adapter.updated", "channel_adapter", a.id, { changed: ["url"] });
    return json({ ok: true });
  });

  tool("save_webhook_config", "saveWebhookConfig", { id: z.string().uuid().nullable().default(null), name: z.string().max(60).default(""), config: webhookConfig, site_id: z.string().uuid().nullable().default(null) }, async (a, t) => {
    const no = requireKey(t, ADAPTER);
    if (no) return no;
    const g = a.id ? await adapterFor(t, a.id, "webhook") : { res: await newSiteOk(t, a.site_id) };
    if (g.res) return g.res;
    const r = await W.saveWebhook(t.workspaceId, a.id, a.name, a.config, "en", a.id ? null : a.site_id);
    if (r.ok === false && r.error === "webhook_limit") return limitRes();
    if (r.ok) await auditMcp(t, a.id ? "channel_adapter.updated" : "channel_adapter.created", "channel_adapter", r.id, a.id ? { changed: ["name", "config"] } : { kind: "webhook", widget_id: a.site_id });
    return json(r);
  });

  tool("delete_webhook", "deleteWebhook", { id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, ADAPTER);
    if (no) return no;
    const g = await adapterFor(t, a.id, "webhook");
    if (g.res) return g.res;
    must(await db().from("channel_adapters").delete().eq("id", a.id).eq("workspace_id", t.workspaceId).eq("kind", "webhook").select("id"));
    await auditMcp(t, "channel_adapter.deleted", "channel_adapter", a.id, { kind: "webhook" });
    return json({ ok: true });
  });

  tool("preview_webhook", "previewWebhook", { config: webhookConfig, site_id: z.string().uuid().nullable().default(null) }, async (a, t) => {
    const no = requireKey(t, ADAPTER) ?? (await newSiteOk(t, a.site_id));
    if (no) return no;
    return json(W.previewWebhook(t.workspaceId, a.config, "en"));
  });

  tool("test_webhook", "testWebhook", { id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, ADAPTER);
    if (no) return no;
    const g = await adapterFor(t, a.id, "webhook");
    if (g.res) return g.res;
    return json(await W.testWebhook(t.workspaceId, a.id, "en"));
  });

  tool("list_webhook_deliveries", "listWebhookDeliveries", { id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, ADAPTER);
    if (no) return no;
    const g = await adapterFor(t, a.id, "webhook");
    if (g.res) return g.res;
    return json(await W.recentDeliveries(t.workspaceId, a.id));
  });

  // 시크릿은 응답으로 나가므로 열람과 재발급 모두 audit 을 남긴다(값은 기록하지 않는다)
  tool("reveal_webhook_secret", "revealWebhookSecret", { id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, ADAPTER);
    if (no) return no;
    const g = await adapterFor(t, a.id, "webhook");
    if (g.res) return g.res;
    const secret = await W.getSecret(t.workspaceId, a.id);
    await auditMcp(t, "webhook.secret_revealed", "channel_adapter", a.id);
    return json({ secret });
  });

  tool("rotate_webhook_secret", "rotateWebhookSecret", { id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, ADAPTER);
    if (no) return no;
    const g = await adapterFor(t, a.id, "webhook");
    if (g.res) return g.res;
    const secret = await W.rotateSecret(t.workspaceId, a.id);
    await auditMcp(t, "webhook.secret_rotated", "channel_adapter", a.id);
    return json({ secret });
  });

  // 내 구독: 토큰 소유 계정 본인 것만 다룬다(account_id 조건)
  tool("set_notify_sites", "setNotifySites", { site_ids: z.array(z.string().uuid()) }, async (a, t) => {
    const no = requireKey(t, SELF);
    if (no) return no;
    const ctx = await mcpCtx(t);
    const scope = await accountSiteIds(ctx, ["conversation.read.all", "conversation.read.assigned"]);
    const on = new Set(a.site_ids);
    const off = scope.filter((id) => !on.has(id));
    if (scope.length) must(await db().from("notify_site_prefs").delete().eq("workspace_id", t.workspaceId).eq("account_id", t.accountId).in("widget_id", scope).select("widget_id"));
    if (off.length) must(await db().from("notify_site_prefs").insert(off.map((widget_id) => ({ workspace_id: t.workspaceId, account_id: t.accountId, widget_id, muted: true }))).select("widget_id"));
    await auditMcp(t, "notification_subscription.updated", "account", t.accountId, { changed: ["notify_sites"], muted: off });
    return json({ ok: true, muted: off });
  });

  tool("save_email_subscription", "saveEmailSubscription", { types: z.array(z.enum(TYPES)), enabled: z.boolean().default(true) }, async (a, t) => {
    const no = requireKey(t, SELF);
    if (no) return no;
    const ok = await saveMyEmailSubscription(await mcpCtx(t), a.enabled);
    if (ok) {
      await saveMyEventTypes(t.workspaceId, t.accountId, typesOnly(a.types)); // 이벤트는 멤버 단위
      await auditMcp(t, "notification_subscription.updated", "account", t.accountId, { changed: ["email", "event_types"], enabled: a.enabled });
    }
    return json(ok ? { ok: true } : { ok: false, error: tr("en", "settings.notifications.noEmailChannel") });
  });

  tool("update_subscription", "updateSubscription", { id: z.string().uuid(), types: z.array(z.enum(TYPES)), enabled: z.boolean() }, async (a, t) => {
    const no = requireKey(t, SELF);
    if (no) return no;
    const r = must(await db().from("subscriptions").update({ enabled: a.enabled }).eq("id", a.id).eq("workspace_id", t.workspaceId).eq("account_id", t.accountId).select("id")) as unknown[];
    if (r.length) {
      await saveMyEventTypes(t.workspaceId, t.accountId, typesOnly(a.types)); // 이벤트는 멤버 단위
      await auditMcp(t, "notification_subscription.updated", "subscription", a.id, { changed: ["enabled", "event_types"], enabled: a.enabled });
    }
    return r.length ? json({ ok: true }) : notFound();
  });

  tool("remove_subscription", "removeSubscription", { id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, SELF);
    if (no) return no;
    const r = must(await db().from("subscriptions").delete().eq("id", a.id).eq("workspace_id", t.workspaceId).eq("account_id", t.accountId).select("id")) as unknown[];
    if (r.length) await auditMcp(t, "notification_subscription.deleted", "subscription", a.id);
    return r.length ? json({ ok: true }) : notFound();
  });

  tool("send_test_notification", "sendTestNotification", {}, async (_a, t) => {
    const no = requireKey(t, SELF);
    if (no) return no;
    const res = await sendMyTest(await mcpCtx(t));
    return json(res ? { ok: true, results: res.map((r) => ({ channel: r.adapter, status: r.status, error: r.error })) } : { ok: false, error: tr("en", "settings.notifications.noneEnabled") });
  });
}
