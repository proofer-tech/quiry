import "server-only";
import { randomBytes } from "node:crypto";
import { db, must } from "../db";
import type { AdapterRow } from "./types";

export const OPERATOR_TYPES = [
  { key: "conversation.opened", label: "새 문의" },
  { key: "message.from_contact", label: "고객의 새 메시지" },
] as const;

export type SubscriptionRow = {
  id: string; workspace_id: string; adapter_id: string; account_id: string | null; target: Record<string, unknown>;
  notification_types: string[]; enabled: boolean; created_at: string;
};

export async function listAdapters(wsId: string) {
  return must(await db().from("channel_adapters").select("*").eq("workspace_id", wsId).order("audience").order("created_at")) as AdapterRow[];
}

export async function mySubscriptions(wsId: string, accountId: string) {
  return must(await db().from("subscriptions").select("*").eq("workspace_id", wsId).eq("account_id", accountId).order("created_at")) as SubscriptionRow[];
}

// 처음 들어온 운영자에게 메일 구독을 하나 만들어 둔다(계정 메일로, 모든 운영자 알림)
export async function ensureDefaultSubscriptions(wsId: string, account: { id: string; email: string }) {
  const existing = await mySubscriptions(wsId, account.id);
  if (existing.length) return;
  const email = (must(await db().from("channel_adapters").select("id").eq("workspace_id", wsId).eq("kind", "email").eq("audience", "operator").limit(1)) as { id: string }[])[0];
  if (!email || !account.email) return;
  await db().from("subscriptions").insert({
    workspace_id: wsId, adapter_id: email.id, account_id: account.id, target: { email: account.email },
    notification_types: OPERATOR_TYPES.map((t) => t.key),
  });
}

export const newWebhookSecret = () => randomBytes(24).toString("hex");
