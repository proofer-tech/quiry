import "server-only";
import { randomUUID } from "node:crypto";
import { db, must } from "../db";
import { BASE_URL } from "./core";
import { newWebhookSecret } from "./subscriptions";
import { buildRequest, maskRequest, sendRequest, varsFor, webhookConfigSchema, type WebhookConfig } from "./adapters/webhook";
import type { NotificationRow } from "./types";

// 웹훅 설정 저장, 미리 보기, 시험 보내기, 기록. 권한 검사는 호출하는 서버 액션이 한다.
export type WebhookInput = Omit<WebhookConfig, "secret">;

const SAMPLE_CONTACT = { name: "홍길동", email: "gildong@example.com" };
const sampleNotification = (wsId: string): NotificationRow => ({
  id: randomUUID(), workspace_id: wsId, type: "message.from_contact", audience: "operator", conversation_id: randomUUID(),
  recipient_account_id: null, recipient_contact_id: null,
  payload: { workspace_name: "예시 워크스페이스", page_url: "https://example.com/consulting?utm=x", title: "홍길동 님의 새 메시지 1건", lines: ["안녕하세요, 문의드려요."], url: `${BASE_URL()}/console/example/inbox` },
});

export function parseInput(input: unknown, secret: string) {
  const r = webhookConfigSchema.safeParse({ ...(input as object), secret });
  if (!r.success) {
    const msg = r.error.issues.some((i) => i.message === "header_newline") ? "헤더에 줄바꿈을 넣을 수 없어요." : "웹훅 설정을 확인해 주세요.";
    return { ok: false as const, error: msg };
  }
  if (!/^https:\/\//.test(r.data.url)) return { ok: false as const, error: "https:// 로 시작하는 주소를 입력해 주세요." };
  return { ok: true as const, config: r.data };
}

export async function saveWebhook(wsId: string, id: string | null, name: string, input: unknown) {
  let secret = newWebhookSecret();
  if (id) {
    const cur = must(await db().from("channel_adapters").select("config").eq("id", id).eq("workspace_id", wsId).eq("kind", "webhook").single()) as { config: { secret?: string } };
    secret = cur.config.secret ?? secret;
  }
  const p = parseInput(input, secret);
  if (!p.ok) return p;
  const nm = name.trim().slice(0, 60) || "웹훅";
  if (id) must(await db().from("channel_adapters").update({ name: nm, config: p.config }).eq("id", id).eq("workspace_id", wsId).select("id"));
  else id = (must(await db().from("channel_adapters").insert({ workspace_id: wsId, kind: "webhook", name: nm, audience: "operator", config: p.config }).select("id").single()) as { id: string }).id;
  return { ok: true as const, id };
}

export function previewWebhook(wsId: string, input: unknown) {
  const p = parseInput(input, "preview-secret-preview");
  if (!p.ok) return p;
  const n = sampleNotification(wsId);
  try {
    const v = varsFor(n, { widget: "예시 위젯", contact: SAMPLE_CONTACT, includeContact: p.config.include_contact });
    return { ok: true as const, request: maskRequest(buildRequest(p.config, v, n.id)) };
  } catch (e) { return { ok: false as const, error: (e as Error).message }; }
}

export async function testWebhook(wsId: string, id: string) {
  const a = must(await db().from("channel_adapters").select("id,config").eq("id", id).eq("workspace_id", wsId).eq("kind", "webhook").single()) as { id: string; config: unknown };
  const p = webhookConfigSchema.safeParse(a.config);
  if (!p.success) return { ok: false as const, error: "웹훅 설정을 확인해 주세요." };
  const n = sampleNotification(wsId);
  const nrow = must(await db().from("notifications").insert({ ...n, id: undefined, type: "test", conversation_id: null, recipient_account_id: null }).select("*").single()) as NotificationRow;
  let req;
  try { req = buildRequest(p.data, varsFor(n, { widget: "예시 위젯", contact: SAMPLE_CONTACT, includeContact: p.data.include_contact }), nrow.id); }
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
