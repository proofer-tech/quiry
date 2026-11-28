"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { requireAccount, requirePermission } from "@/lib/console-auth";
import { BASE_URL, adaptersOf, deliver, defaultDeps, readSettings, type DeliveryPlan } from "@/lib/notify/core";
import { OPERATOR_TYPES, mySubscriptions, newWebhookSecret } from "@/lib/notify/subscriptions";
import type { NotificationRow } from "@/lib/notify/types";
import * as W from "@/lib/notify/webhook-admin";

const back = (ws: string, msg?: string) => {
  revalidatePath(`/console/${ws}/settings/notifications`);
  redirect(`/console/${ws}/settings/notifications${msg ? `?m=${encodeURIComponent(msg)}` : ""}`);
};
const num = (f: FormData, k: string, min: number, max: number, d: number) => {
  const v = Number(f.get(k));
  return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d;
};
const typesFrom = (f: FormData) => OPERATOR_TYPES.map((t) => t.key).filter((k) => f.get(`type:${k}`) === "on");

// 시험 결과를 사람이 읽는 말로. 내부 값은 화면에 내보내지 않는다
const KIND: Record<string, string> = { email: "이메일 알림", web_push: "브라우저 알림", webhook: "웹훅", sms: "문자 알림" };
const SKIPPED: Record<string, string> = {
  no_email: "받을 이메일 주소가 없어 보내지 않았어요",
  no_subscription: "알림을 켠 브라우저가 없어 보내지 않았어요",
  vapid_not_configured: "브라우저 알림이 설정되지 않아 보내지 않았어요",
  sms_not_configured: "준비 중이라 보내지 않았어요",
  no_url: "웹훅 주소가 없어 보내지 않았어요",
  invalid_target: "받는 곳 정보가 올바르지 않아 보내지 않았어요",
  adapter_not_registered: "지금은 쓸 수 없어 보내지 않았어요",
};
function resultText(status: string, error?: string) {
  if (status === "sent") return "보냈어요";
  if (status === "skipped") return SKIPPED[error ?? ""] ?? "보내지 않았어요";
  if (error === "subscription_gone") return "이 브라우저가 알림을 받지 않아 받기를 껐어요";
  if (error?.startsWith("http_")) return "웹훅 주소가 오류로 답해 보내지 못했어요";
  return "보내지 못했어요";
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
  back(ws, "저장했어요.");
}

// 어댑터 켜고 끄기, 웹훅 추가와 삭제
export async function toggleAdapter(ws: string, id: string, enabled: boolean) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  must(await db().from("channel_adapters").update({ enabled }).eq("id", id).eq("workspace_id", ctx.workspace.id).select("id"));
  revalidatePath(`/console/${ws}/settings/notifications`);
}

export async function addWebhook(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  const name = String(f.get("name") ?? "").trim().slice(0, 60) || "웹훅";
  const url = String(f.get("url") ?? "").trim();
  try { if (!/^https:\/\//.test(url)) throw new Error(); new URL(url); } catch { return back(ws, "https:// 로 시작하는 주소를 입력해 주세요."); }
  must(await db().from("channel_adapters").insert({
    workspace_id: ctx.workspace.id, kind: "webhook", name, audience: "operator", config: { url, secret: newWebhookSecret() },
  }).select("id"));
  back(ws, "웹훅을 추가했어요.");
}

export async function updateWebhookUrl(ws: string, id: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  const url = String(f.get("url") ?? "").trim();
  try { if (!/^https:\/\//.test(url)) throw new Error(); new URL(url); } catch { return back(ws, "https:// 로 시작하는 주소를 입력해 주세요."); }
  const a = must(await db().from("channel_adapters").select("config").eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").single()) as { config: Record<string, unknown> };
  must(await db().from("channel_adapters").update({ config: { ...a.config, url } }).eq("id", id).select("id"));
  back(ws, "웹훅 주소를 바꿨어요.");
}

export async function removeWebhook(ws: string, id: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  must(await db().from("channel_adapters").delete().eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").select("id"));
  back(ws, "웹훅을 삭제했어요.");
}

// 내 구독
export async function saveEmailSubscription(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back(ws, "이메일 주소를 확인해 주세요.");
  const adapter = (await adaptersOf(ctx.workspace.id, "operator")).find((a) => a.kind === "email");
  const all = must(await db().from("channel_adapters").select("id").eq("workspace_id", ctx.workspace.id).eq("kind", "email").eq("audience", "operator").limit(1)) as { id: string }[];
  const adapterId = adapter?.id ?? all[0]?.id;
  if (!adapterId) return back(ws, "이메일 알림 채널이 없어요. 관리자에게 요청해 주세요.");
  const mine = (await mySubscriptions(ctx.workspace.id, ctx.account.id)).find((s) => s.adapter_id === adapterId);
  const row = { target: { email }, notification_types: typesFrom(f), enabled: f.get("enabled") === "on" };
  if (mine) must(await db().from("subscriptions").update(row).eq("id", mine.id).select("id"));
  else must(await db().from("subscriptions").insert({ ...row, workspace_id: ctx.workspace.id, adapter_id: adapterId, account_id: ctx.account.id }).select("id"));
  back(ws, "이메일 알림을 저장했어요.");
}

export async function addWebhookSubscription(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  const adapterId = String(f.get("adapter_id") ?? "");
  const a = must(await db().from("channel_adapters").select("id").eq("id", adapterId).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook").maybeSingle());
  if (!a) return back(ws, "웹훅을 골라 주세요.");
  must(await db().from("subscriptions").insert({
    workspace_id: ctx.workspace.id, adapter_id: adapterId, account_id: ctx.account.id, target: {}, notification_types: typesFrom(f),
  }).select("id"));
  back(ws, "웹훅 구독을 추가했어요.");
}

export async function updateSubscriptionTypes(ws: string, id: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  must(await db().from("subscriptions").update({ notification_types: typesFrom(f), enabled: f.get("enabled") === "on" })
    .eq("id", id).eq("account_id", ctx.account.id).select("id"));
  back(ws, "저장했어요.");
}

export async function removeSubscription(ws: string, id: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  must(await db().from("subscriptions").delete().eq("id", id).eq("account_id", ctx.account.id).select("id"));
  back(ws, "구독을 삭제했어요.");
}

// 내 구독 전부로 시험 알림
export async function sendTest(ws: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.subscribe.self");
  const subs = (await mySubscriptions(ctx.workspace.id, ctx.account.id)).filter((s) => s.enabled);
  const adapters = await adaptersOf(ctx.workspace.id, "operator");
  const plans: DeliveryPlan[] = subs.map((s) => ({ adapter: adapters.find((a) => a.id === s.adapter_id)!, target: s.target, subscriptionId: s.id })).filter((p) => !!p.adapter);
  if (!plans.length) return back(ws, "받기를 켠 알림이 없어요.");
  const n = must(await db().from("notifications").insert({
    workspace_id: ctx.workspace.id, type: "test", audience: "operator", recipient_account_id: ctx.account.id,
    payload: { workspace_name: ctx.workspace.name, title: "시험 알림", lines: ["quiry에서 보낸 시험 알림이에요."], url: `${BASE_URL()}/console/${ws}/settings/notifications` },
  }).select("*").single()) as NotificationRow;
  const res = await deliver(n, plans, defaultDeps);
  back(ws, `시험 알림: ${res.map((r) => `${KIND[r.adapter] ?? "알림"} ${resultText(r.status, r.error)}`).join(", ")}`);
}

// 웹훅 설정(새 구조). 화면은 객체로 부르고 결과 객체를 받는다
async function manage(ws: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "notification.adapter.manage");
  return ctx.workspace.id;
}
export async function saveWebhookConfig(ws: string, id: string | null, name: string, input: unknown) {
  const r = await W.saveWebhook(await manage(ws), id, name, input);
  if (r.ok) revalidatePath(`/console/${ws}/settings/notifications`);
  return r;
}
export async function previewWebhookConfig(ws: string, input: unknown) { return W.previewWebhook(await manage(ws), input); }
export async function testWebhookConfig(ws: string, id: string) { return W.testWebhook(await manage(ws), id); }
export async function webhookDeliveries(ws: string, id: string) { return W.recentDeliveries(await manage(ws), id); }
export async function revealWebhookSecret(ws: string, id: string) { return W.getSecret(await manage(ws), id); }
export async function rotateWebhookSecret(ws: string, id: string) { return W.rotateSecret(await manage(ws), id); }
