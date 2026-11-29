"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { t, type Locale } from "@/lib/i18n";
import { requireAccount, requirePermission } from "@/lib/console-auth";
import { BASE_URL, adaptersOf, deliver, defaultDeps, readSettings, type DeliveryPlan } from "@/lib/notify/core";
import { OPERATOR_TYPES, mySubscriptions, newWebhookSecret } from "@/lib/notify/subscriptions";
import type { NotificationRow } from "@/lib/notify/types";
import { accountSiteIds } from "@/lib/site-scope";
import * as W from "@/lib/notify/webhook-admin";
import { assertCanSite } from "@/lib/site-scope";

const back = (ws: string, msg?: string) => {
  revalidatePath(`/console/${ws}/settings/me/notifications`);
  redirect(`/console/${ws}/settings/me/notifications${msg ? `?m=${encodeURIComponent(msg)}` : ""}`);
};
const num = (f: FormData, k: string, min: number, max: number, d: number) => {
  const v = Number(f.get(k));
  return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d;
};
const typesFrom = (f: FormData) => OPERATOR_TYPES.map((t) => t.key).filter((k) => f.get(`type:${k}`) === "on");

// 시험 결과를 사람이 읽는 말로. 내부 값은 화면에 내보내지 않는다
const KIND: Record<string, string> = { email: "settings.notifications.emailNotifications", web_push: "settings.notifications.browserNotifications", webhook: "settings.notifications.webhook", sms: "settings.notifications.smsNotifications" };
const SKIPPED: Record<string, string> = {
  no_email: "noEmail", no_subscription: "noSubscription", vapid_not_configured: "vapidNotConfigured", sms_not_configured: "smsNotConfigured",
  no_url: "noUrl", invalid_target: "invalidTarget", adapter_not_registered: "adapterNotRegistered",
};
function resultText(L: Locale, status: string, error?: string) {
  const r = (k: string) => t(L, `settings.notifications.result.${k}`);
  if (status === "sent") return r("sent");
  if (status === "skipped") return SKIPPED[error ?? ""] ? t(L, `settings.notifications.skipped.${SKIPPED[error ?? ""]}`) : r("notSent");
  if (error === "subscription_gone") return r("subscriptionGone");
  if (error?.startsWith("http_")) return r("httpError");
  return r("failed");
}

// 워크스페이스 기본값
export async function saveRules(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.rule.manage");
  const cur = readSettings(ctx.workspace.settings);
  const settings = {
    ...ctx.workspace.settings,
    contactNotify: {
      delaySec: num(f, "delaySec", 0, 86400, cur.contact.delaySec),
      minIntervalSec: num(f, "minIntervalSec", 0, 86400, cur.contact.minIntervalSec),
      activeWindowSec: num(f, "activeWindowSec", 15, 600, cur.contact.activeWindowSec),
      channels: ["email", "sms"].filter((c) => f.get(`ch:${c}`) === "on"),
    },
    operatorNotify: {
      debounceSec: num(f, "debounceSec", 0, 3600, cur.operator.debounceSec),
      viewingWindowSec: cur.operator.viewingWindowSec,
    },
  };
  must(await db().from("workspaces").update({ settings }).eq("id", ctx.workspace.id).select("id"));
  back(ws, t(ctx.locale, "common.saved"));
}

// 어댑터 켜고 끄기, 웹훅 추가와 삭제
// 채널(어댑터)은 사이트 범위다: 그 채널의 사이트에 알림 채널 권한이 있어야 한다(widget_id null 은 모든 사이트 범위 그룹만)
async function guardAdapter(ws: string, id: string) {
  const ctx = await requireAccount(ws);
  const a = await db().from("channel_adapters").select("widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle();
  if (a.error || !a.data) throw new Error("not_found");
  await assertCanSite(ctx, "notification.adapter.manage", a.data.widget_id as string | null);
  return ctx;
}
export async function toggleAdapter(ws: string, id: string, enabled: boolean) {
  const ctx = await guardAdapter(ws, id);
  must(await db().from("channel_adapters").update({ enabled }).eq("id", id).eq("workspace_id", ctx.workspace.id).select("id"));
  revalidatePath(`/console/${ws}/settings/notifications`);
}

export async function addWebhook(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  const name = String(f.get("name") ?? "").trim().slice(0, 60) || t(ctx.locale, "notify.adapter.webhook");
  const url = String(f.get("url") ?? "").trim();
  try { if (!/^https:\/\//.test(url)) throw new Error(); new URL(url); } catch { return back(ws, t(ctx.locale, "webhook.error.httpsOnly")); }
  must(await db().from("channel_adapters").insert({
    workspace_id: ctx.workspace.id, kind: "webhook", name, audience: "operator", config: { url, secret: newWebhookSecret() },
  }).select("id"));
  back(ws, t(ctx.locale, "settings.notifications.webhookAdded"));
}

export async function updateWebhookUrl(ws: string, id: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  const url = String(f.get("url") ?? "").trim();
  try { if (!/^https:\/\//.test(url)) throw new Error(); new URL(url); } catch { return back(ws, t(ctx.locale, "webhook.error.httpsOnly")); }
  const a = must(await db().from("channel_adapters").select("config").eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").single()) as { config: Record<string, unknown> };
  must(await db().from("channel_adapters").update({ config: { ...a.config, url } }).eq("id", id).select("id"));
  back(ws, t(ctx.locale, "settings.notifications.webhookUrlChanged"));
}

export async function removeWebhook(ws: string, id: string, site?: string) {
  const ctx = await guardAdapter(ws, id);
  must(await db().from("channel_adapters").delete().eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").select("id"));
  if (site) { revalidatePath(`/console/${ws}/settings/sites/${site}/notifications`); redirect(`/console/${ws}/settings/sites/${site}/notifications`); }
  back(ws, t(ctx.locale, "settings.notifications.webhookDeleted"));
}

// 받을 사이트: 권한 범위 안의 사이트만 다룬다. 체크 안 한 사이트는 끈 행(muted)으로 둔다
export async function saveNotifySites(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  const scope = await accountSiteIds(ctx, ["conversation.read.all", "conversation.read.assigned"]);
  const on = new Set(f.getAll("site").map(String));
  const off = scope.filter((id) => !on.has(id));
  const wsId = ctx.workspace.id;
  if (scope.length) must(await db().from("notify_site_prefs").delete().eq("workspace_id", wsId).eq("account_id", ctx.account.id).in("widget_id", scope).select("widget_id"));
  if (off.length) must(await db().from("notify_site_prefs").insert(off.map((widget_id) => ({ workspace_id: wsId, account_id: ctx.account.id, widget_id, muted: true }))).select("widget_id"));
  back(ws, t(ctx.locale, "settings.notifications.sitesSaved"));
}

// 내 구독
export async function saveEmailSubscription(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  const email = ctx.account.email; // 알림은 계정 이메일로 간다(내 정보에서 바꾼다)
  const adapter = (await adaptersOf(ctx.workspace.id, "operator")).find((a) => a.kind === "email");
  const all = must(await db().from("channel_adapters").select("id").eq("workspace_id", ctx.workspace.id).eq("kind", "email").eq("audience", "operator").limit(1)) as { id: string }[];
  const adapterId = adapter?.id ?? all[0]?.id;
  if (!adapterId) return back(ws, t(ctx.locale, "settings.notifications.noEmailChannel"));
  const mine = (await mySubscriptions(ctx.workspace.id, ctx.account.id)).find((s) => s.adapter_id === adapterId);
  const row = { target: { email }, notification_types: typesFrom(f), enabled: f.get("enabled") === "on" };
  if (mine) must(await db().from("subscriptions").update(row).eq("id", mine.id).select("id"));
  else must(await db().from("subscriptions").insert({ ...row, workspace_id: ctx.workspace.id, adapter_id: adapterId, account_id: ctx.account.id }).select("id"));
  back(ws, t(ctx.locale, "settings.notifications.emailSaved"));
}

export async function updateSubscriptionTypes(ws: string, id: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  must(await db().from("subscriptions").update({ notification_types: typesFrom(f), enabled: f.get("enabled") === "on" })
    .eq("id", id).eq("account_id", ctx.account.id).select("id"));
  back(ws, t(ctx.locale, "common.saved"));
}

export async function removeSubscription(ws: string, id: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  must(await db().from("subscriptions").delete().eq("id", id).eq("account_id", ctx.account.id).select("id"));
  back(ws, t(ctx.locale, "settings.notifications.subscriptionDeleted"));
}

// 내 구독 전부로 시험 알림
export async function sendTest(ws: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  const subs = (await mySubscriptions(ctx.workspace.id, ctx.account.id)).filter((s) => s.enabled);
  const adapters = await adaptersOf(ctx.workspace.id, "operator");
  const plans: DeliveryPlan[] = subs.map((s) => ({ adapter: adapters.find((a) => a.id === s.adapter_id)!, target: s.target, subscriptionId: s.id })).filter((p) => !!p.adapter)
    .map((p) => (p.adapter.kind === "email" ? { ...p, target: { ...p.target, email: ctx.account.email } } : p));
  if (!plans.length) return back(ws, t(ctx.locale, "settings.notifications.noneEnabled"));
  const n = must(await db().from("notifications").insert({
    workspace_id: ctx.workspace.id, type: "test", audience: "operator", recipient_account_id: ctx.account.id,
    payload: { workspace_name: ctx.workspace.name, title: t(ctx.locale, "settings.notifications.testTitle"), lines: [t(ctx.locale, "settings.notifications.testBody")], url: `${BASE_URL()}/console/${ws}/settings/notifications` },
  }).select("*").single()) as NotificationRow;
  const res = await deliver(n, plans, defaultDeps);
  back(ws, t(ctx.locale, "settings.notifications.testSummary", { results: res.map((r) => t(ctx.locale, "settings.notifications.testItem", { channel: t(ctx.locale, KIND[r.adapter] ?? "settings.nav.notifications"), result: resultText(ctx.locale, r.status, r.error) })).join(", ") }));
}

// 웹훅 설정(새 구조). 화면은 객체로 부르고 결과 객체를 받는다
// 새 웹훅은 siteId 사이트에, 기존 웹훅은 그 웹훅의 사이트 범위로 권한을 본다
async function manageCtx(ws: string, id: string | null, siteId?: string | null) {
  if (id) return guardAdapter(ws, id);
  const ctx = await requireAccount(ws);
  await assertCanSite(ctx, "notification.adapter.manage", siteId ?? null);
  return ctx;
}
const manage = async (ws: string, id: string) => (await manageCtx(ws, id)).workspace.id;
export async function saveWebhookConfig(ws: string, id: string | null, name: string, input: unknown, siteId: string | null = null) {
  const c = await manageCtx(ws, id, siteId);
  const r = await W.saveWebhook(c.workspace.id, id, name, input, c.locale, siteId);
  if (r.ok) revalidatePath(`/console/${ws}/settings`, "layout");
  return r;
}
export async function previewWebhookConfig(ws: string, input: unknown, siteId: string | null = null) { const c = await manageCtx(ws, null, siteId); return W.previewWebhook(c.workspace.id, input, c.locale); }
export async function testWebhookConfig(ws: string, id: string) { const c = await manageCtx(ws, id); return W.testWebhook(c.workspace.id, id, c.locale); }
export async function webhookDeliveries(ws: string, id: string) { return W.recentDeliveries(await manage(ws, id), id); }
export async function revealWebhookSecret(ws: string, id: string) { return W.getSecret(await manage(ws, id), id); }
export async function rotateWebhookSecret(ws: string, id: string) { return W.rotateSecret(await manage(ws, id), id); }
