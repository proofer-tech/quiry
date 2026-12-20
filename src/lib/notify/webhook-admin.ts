import "server-only";
import { loadPlanTable } from "../plan-load";
import { planLimit } from "../plan-table";
import { randomUUID } from "node:crypto";
import { db, must } from "../db";
import { BASE_URL } from "./core";
import { chatBaseUrl, formBaseUrl } from "../base-url";
import { t, type Locale } from "../i18n";
import { newWebhookSecret } from "./subscriptions";
import { formMessage, buildRequest, maskRequest, sendRequest, varsFor, webhookConfigSchema, type WebhookConfig } from "./adapters/webhook";
import type { NotificationRow } from "./types";

// 웹훅 설정 저장, 미리 보기, 시험 보내기, 기록. 권한 검사는 호출하는 서버 액션이 한다.
// Free 웹훅 1개 한도(DB 트리거 webhooks_limit_check 가 던지는 오류)
export const isWebhookLimit = (e: unknown) => (e as { code?: string })?.code === "P0001" && String((e as Error).message).includes("webhook_limit");
// 새로 추가하기 전에 화면이 미리 묻는 용도: 웹훅 한도가 있고 이미 한도만큼 있으면 true(최종 판정은 DB 트리거)
export async function webhookAddBlocked(wsId: string) {
  await loadPlanTable();
  const w = must(await db().from("workspaces").select("plan,plan_override").eq("id", wsId).single()) as { plan: string; plan_override: unknown };
  const lim = planLimit(w, "webhook_limit");
  if (lim === null) return false;
  const n = must(await db().from("channel_adapters").select("id").eq("workspace_id", wsId).eq("kind", "webhook").limit(lim)) as unknown[];
  return n.length >= lim;
}

export type WebhookInput = Omit<WebhookConfig, "secret">;

// 예시 데이터는 보는 사람(웹훅을 설정하는 멤버)의 언어로 만든다
const sampleContact = (L: Locale) => ({ name: t(L, "webhook.sample.contactName"), email: "gildong@example.com" });
// 예시는 새 문의와 고객 메시지를 고른 웹훅이면 고객 메시지, 설문 변경만 고른 웹훅이면 설문 변경(보관) 이벤트다
const sampleForm = (wsId: string, L: Locale): NotificationRow => {
  const name = t(L, "webhook.sample.formName");
  return { id: randomUUID(), workspace_id: wsId, type: "form.status_changed", audience: "operator", conversation_id: null, recipient_account_id: null, recipient_contact_id: null,
    payload: { workspace_name: t(L, "webhook.sample.workspaceName"), locale: L, title: formMessage(L, "form.status_changed", "archived", name), lines: [], url: `${formBaseUrl()}/example/f/${randomUUID()}`, form_id: randomUUID(), form_name: name, status: "archived", started_via: "" } };
};
const sampleFor = (events: readonly string[], wsId: string, L: Locale) => (events.some((e) => !e.startsWith("form.")) || !events.length ? sampleNotification(wsId, L) : sampleForm(wsId, L));
const sampleNotification = (wsId: string, L: Locale): NotificationRow => ({
  id: randomUUID(), workspace_id: wsId, type: "message.from_contact", audience: "operator", conversation_id: randomUUID(),
  recipient_account_id: null, recipient_contact_id: null,
  payload: { workspace_name: t(L, "webhook.sample.workspaceName"), locale: L, page_url: "https://example.com/consulting?utm=x", title: t(L, "webhook.sample.title"), lines: [t(L, "webhook.sample.line")], url: `${chatBaseUrl()}/console/example/inbox` },
});

export function parseInput(input: unknown, secret: string, L: Locale = "ko") {
  const r = webhookConfigSchema.safeParse({ ...(input as object), secret });
  if (!r.success) {
    const msg = r.error.issues.some((i) => i.message === "header_newline") ? t(L, "webhook.error.headerNewline") : t(L, "webhook.error.checkSettings");
    return { ok: false as const, error: msg };
  }
  if (!/^https:\/\//.test(r.data.url)) return { ok: false as const, error: t(L, "webhook.error.httpsOnly") };
  return { ok: true as const, config: r.data };
}

export async function saveWebhook(wsId: string, id: string | null, name: string, input: unknown, L: Locale = "ko", siteId: string | null = null, moveSite = false) {
  let secret = newWebhookSecret();
  if (id) {
    const cur = must(await db().from("channel_adapters").select("config").eq("id", id).eq("workspace_id", wsId).eq("kind", "webhook").single()) as { config: { secret?: string } };
    secret = cur.config.secret ?? secret;
  }
  const p = parseInput(input, secret, L);
  if (!p.ok) return p;
  const nm = name.trim().slice(0, 60) || t(L, "notify.adapter.webhook");
  if (id) must(await db().from("channel_adapters").update({ name: nm, config: p.config, ...(moveSite ? { widget_id: siteId } : {}) }).eq("id", id).eq("workspace_id", wsId).select("id"));
  else {
    const ins = await db().from("channel_adapters").insert({ workspace_id: wsId, kind: "webhook", name: nm, audience: "operator", config: p.config, widget_id: siteId }).select("id").single();
    if (ins.error && isWebhookLimit(Object.assign(new Error(ins.error.message), { code: ins.error.code }))) return { ok: false as const, error: "webhook_limit" };
    id = (must(ins) as { id: string }).id;
  }
  return { ok: true as const, id };
}

export function previewWebhook(wsId: string, input: unknown, L: Locale = "ko") {
  const p = parseInput(input, "preview-secret-preview", L);
  if (!p.ok) return p;
  const n = sampleFor(p.config.events, wsId, L);
  try {
    const v = varsFor(n, { widget: t(L, "webhook.sample.widgetName"), contact: sampleContact(L), includeContact: p.config.include_contact });
    return { ok: true as const, request: maskRequest(buildRequest(p.config, v, n.id)) };
  } catch (e) { return { ok: false as const, error: (e as Error).message }; }
}

export async function testWebhook(wsId: string, id: string, L: Locale = "ko") {
  const a = must(await db().from("channel_adapters").select("id,config").eq("id", id).eq("workspace_id", wsId).eq("kind", "webhook").single()) as { id: string; config: unknown };
  const p = webhookConfigSchema.safeParse(a.config);
  if (!p.success) return { ok: false as const, error: t(L, "webhook.error.checkSettings") };
  const n = sampleFor(p.data.events, wsId, L);
  const nrow = must(await db().from("notifications").insert({ ...n, id: undefined, type: "test", conversation_id: null, recipient_account_id: null }).select("*").single()) as NotificationRow;
  let req;
  try { req = buildRequest(p.data, varsFor(n, { widget: t(L, "webhook.sample.widgetName"), contact: sampleContact(L), includeContact: p.data.include_contact }), nrow.id); }
  catch (e) { return { ok: false as const, error: (e as Error).message }; }
  const r = await sendRequest(req);
  await db().from("deliveries").insert({ notification_id: nrow.id, adapter_id: id, target: {}, status: r.status, attempts: 1, last_error: r.error ?? null, response_status: r.response_status, duration_ms: r.duration_ms, test: true, sent_at: r.status === "sent" ? new Date().toISOString() : null });
  return { ok: true as const, status: r.status, response_status: r.response_status, duration_ms: r.duration_ms, error: r.error };
}

export type DeliveryItem = { id: string; status: string; last_error: string | null; response_status: number | null; duration_ms: number | null; test: boolean; created_at: string; notifications: { type: string } | null };
export async function recentDeliveries(wsId: string, id: string) {
  must(await db().from("channel_adapters").select("id").eq("id", id).eq("workspace_id", wsId).eq("kind", "webhook").single());
  return must(await db().from("deliveries").select("id,status,last_error,response_status,duration_ms,test,created_at,notifications(type)").eq("adapter_id", id).order("created_at", { ascending: false }).limit(20)) as unknown as DeliveryItem[];
}

export async function getSecret(wsId: string, id: string) {
  const a = must(await db().from("channel_adapters").select("config").eq("id", id).eq("workspace_id", wsId).eq("kind", "webhook").single()) as { config: { secret?: string } };
  return a.config.secret ?? "";
}

export async function rotateSecret(wsId: string, id: string) {
  const a = must(await db().from("channel_adapters").select("config").eq("id", id).eq("workspace_id", wsId).eq("kind", "webhook").single()) as { config: Record<string, unknown> };
  const secret = newWebhookSecret();
  must(await db().from("channel_adapters").update({ config: { ...a.config, secret } }).eq("id", id).eq("workspace_id", wsId).select("id"));
  return secret;
}
