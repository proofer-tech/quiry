"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { t, type Locale } from "@/lib/i18n";
import { requireAccount, requirePermission } from "@/lib/console-auth";
import { OPERATOR_TYPES, newWebhookSecret, saveMyEventTypes } from "@/lib/notify/subscriptions";
import { isHttpsUrl, saveMyEmailSubscription, saveRuleSettings, sendMyTest } from "@/lib/notify/self-service";
import { accountSiteIds } from "@/lib/site-scope";
import * as W from "@/lib/notify/webhook-admin";
import { isWebhookLimit } from "@/lib/notify/webhook-admin";
import { assertCanSite } from "@/lib/site-scope";
import { audit } from "@/lib/settings";
import { purgeWidgetConfig } from "@/lib/widget";
import { buildPatch, parseContactNotify, parseOperatorNotify, mailFromName, mailReplyTo } from "@/lib/site-settings";

const back = (ws: string, msg?: string, page = "me/notifications") => {
  revalidatePath(`/console/${ws}/settings/${page}`);
  redirect(`/console/${ws}/settings/${page}${msg ? `?m=${encodeURIComponent(msg)}` : ""}`);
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
  await saveRuleSettings(ctx, {
    delaySec: f.get("delaySec"), minIntervalSec: f.get("minIntervalSec"), activeWindowSec: f.get("activeWindowSec"), debounceSec: f.get("debounceSec"),
    channels: ["email", "sms"].filter((c) => f.get(`ch:${c}`) === "on"),
  });
  await audit(ctx, "notification.rules_updated", "workspace", ctx.workspace.id);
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
  try { must(await db().from("channel_adapters").update({ enabled }).eq("id", id).eq("workspace_id", ctx.workspace.id).select("id")); }
  catch (e) { if (isWebhookLimit(e)) return "webhook_limit" as const; throw e; } // 안내 창은 화면이 띄운다
  await audit(ctx, "adapter.toggled", "channel_adapter", id, { enabled });
  revalidatePath(`/console/${ws}/settings/notifications`);
  revalidatePath(`/console/${ws}/settings/webhooks`);
  return "ok" as const;
}

export async function addWebhook(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  const name = String(f.get("name") ?? "").trim().slice(0, 60) || t(ctx.locale, "notify.adapter.webhook");
  const url = String(f.get("url") ?? "").trim();
  if (!isHttpsUrl(url)) return back(ws, t(ctx.locale, "webhook.error.httpsOnly"));
  try {
    const row = must(await db().from("channel_adapters").insert({
      workspace_id: ctx.workspace.id, kind: "webhook", name, audience: "operator", config: { url, secret: newWebhookSecret() },
    }).select("id").single()) as { id: string };
    await audit(ctx, "webhook.created", "channel_adapter", row.id);
  } catch (e) { if (isWebhookLimit(e)) redirect(`/console/${ws}/settings/notifications?lock=webhook`); throw e; }
  back(ws, t(ctx.locale, "settings.notifications.webhookAdded"));
}

export async function updateWebhookUrl(ws: string, id: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  const url = String(f.get("url") ?? "").trim();
  if (!isHttpsUrl(url)) return back(ws, t(ctx.locale, "webhook.error.httpsOnly"));
  const a = must(await db().from("channel_adapters").select("config").eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").single()) as { config: Record<string, unknown> };
  must(await db().from("channel_adapters").update({ config: { ...a.config, url } }).eq("id", id).select("id"));
  await audit(ctx, "webhook.url_changed", "channel_adapter", id);
  back(ws, t(ctx.locale, "settings.notifications.webhookUrlChanged"));
}

export async function removeWebhook(ws: string, id: string, site?: string) {
  const ctx = await guardAdapter(ws, id);
  must(await db().from("channel_adapters").delete().eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").select("id"));
  await audit(ctx, "webhook.deleted", "channel_adapter", id);
  if (site) { revalidatePath(`/console/${ws}/settings/s/${site}/notifications`); redirect(`/console/${ws}/settings/s/${site}/notifications`); }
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
  await saveMyEventTypes(wsId, ctx.account.id, typesFrom(f)); // 받을 이벤트는 멤버 단위
  await audit(ctx, "notification.sites_updated", "account", ctx.account.id, { muted_sites: off.length });
  back(ws, t(ctx.locale, "settings.notifications.sitesSaved"), f.get("from") === "ws" ? "notifications" : undefined);
}

// 내 구독
export async function saveEmailSubscription(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  if (!(await saveMyEmailSubscription(ctx, f.get("enabled") === "on"))) return back(ws, t(ctx.locale, "settings.notifications.noEmailChannel"));
  await audit(ctx, "subscription.email_saved", "account", ctx.account.id, { enabled: f.get("enabled") === "on" });
  back(ws, t(ctx.locale, "settings.notifications.emailSaved"));
}

export async function updateSubscriptionTypes(ws: string, id: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  must(await db().from("subscriptions").update({ enabled: f.get("enabled") === "on" })
    .eq("id", id).eq("account_id", ctx.account.id).select("id"));
  await audit(ctx, "subscription.updated", "subscription", id, { enabled: f.get("enabled") === "on" });
  back(ws, t(ctx.locale, "common.saved"));
}

export async function removeSubscription(ws: string, id: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  must(await db().from("subscriptions").delete().eq("id", id).eq("account_id", ctx.account.id).select("id"));
  await audit(ctx, "subscription.removed", "subscription", id);
  back(ws, t(ctx.locale, "settings.notifications.subscriptionDeleted"));
}

// 내 구독 전부로 시험 알림
export async function sendTest(ws: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  const res = await sendMyTest(ctx);
  if (!res) return back(ws, t(ctx.locale, "settings.notifications.noneEnabled"));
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
  if (id) await assertCanSite(c, "notification.adapter.manage", siteId); // 사이트를 바꾸면 새 사이트 권한도 필요하다
  const r = await W.saveWebhook(c.workspace.id, id, name, input, c.locale, siteId, true);
  if (r.ok) {
    await audit(c, id ? "webhook.updated" : "webhook.created", "channel_adapter", r.id);
    revalidatePath(`/console/${ws}/settings`, "layout");
  }
  return r;
}
export async function previewWebhookConfig(ws: string, input: unknown, siteId: string | null = null) { const c = await manageCtx(ws, null, siteId); return W.previewWebhook(c.workspace.id, input, c.locale); }
export async function testWebhookConfig(ws: string, id: string) { const c = await manageCtx(ws, id); return W.testWebhook(c.workspace.id, id, c.locale); }
export async function webhookDeliveries(ws: string, id: string) { return W.recentDeliveries(await manage(ws, id), id); }
// 시크릿은 응답으로 나가므로 열람과 재발급 모두 audit 을 남긴다(값은 기록하지 않는다)
export async function revealWebhookSecret(ws: string, id: string) {
  const c = await manageCtx(ws, id);
  const v = await W.getSecret(c.workspace.id, id);
  await audit(c, "webhook.secret_revealed", "channel_adapter", id);
  return v;
}
export async function rotateWebhookSecret(ws: string, id: string) {
  const c = await manageCtx(ws, id);
  const v = await W.rotateSecret(c.workspace.id, id);
  await audit(c, "webhook.secret_rotated", "channel_adapter", id);
  return v;
}

// 워크스페이스 알림 기본값(알림 간격, 알림 메일). 따르는 사이트는 합친 설정 읽기로 바로 반영된다. 권한은 워크스페이스 일반 화면과 같다
export async function saveWsNotify(ws: string, body: Record<string, unknown>): Promise<boolean> {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "workspace.settings");
  const built = buildPatch(body, { notify_contact: parseContactNotify, notify_operator: parseOperatorNotify, mail_from_name: mailFromName, mail_reply_to: mailReplyTo });
  if ("bad" in built || !Object.keys(built.patch).length) return false;
  must(await db().from("workspaces").update(built.patch).eq("id", ctx.workspace.id).select("id").single());
  await purgeWidgetConfig(ctx.workspace.slug);
  await audit(ctx, "workspace.settings_updated", "workspace", ctx.workspace.id, { keys: Object.keys(built.patch) });
  return true;
}

// 웹훅 삭제 후 전체 설정 웹훅 목록으로(모든 사이트와 사이트 전용 모두)
export async function removeAnyWebhook(ws: string, id: string) {
  const ctx = await guardAdapter(ws, id);
  must(await db().from("channel_adapters").delete().eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").select("id"));
  await audit(ctx, "webhook.deleted", "channel_adapter", id);
  revalidatePath(`/console/${ws}/settings/webhooks`);
  redirect(`/console/${ws}/settings/webhooks`);
}

// 모든 사이트 웹훅 삭제 후 워크스페이스 알림 화면으로
export async function removeWsWebhook(ws: string, id: string) {
  const ctx = await guardAdapter(ws, id);
  must(await db().from("channel_adapters").delete().eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").is("widget_id", null).select("id"));
  await audit(ctx, "webhook.deleted", "channel_adapter", id);
  revalidatePath(`/console/${ws}/settings/notifications`);
  redirect(`/console/${ws}/settings/notifications`);
}
