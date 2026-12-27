import "server-only";
import { db, must, type EventRow } from "../db";
import { t } from "../i18n";
import { memberLocale } from "../locale";
import { baseUrl, sendBaseUrl } from "../base-url";
import { adaptersOf, createNotification, defaultDeps, deliver, loadWorkspace, type Deps } from "./core";

// quiry 센드: 발송 결과(send.sent)와 고객의 발송 받기 변경(contact.send_pref_changed)은 멤버 메일과 푸시에는 보내지 않고, 이 이벤트를 켠 웹훅에만 바로 보낸다(링크 고객 연결과 같은 방식).
export const SEND_WEBHOOK_EVENTS = ["send.sent", "contact.send_pref_changed"];
export async function onSendWebhookEvent(e: EventRow, deps: Deps = defaultDeps) {
  if (!SEND_WEBHOOK_EVENTS.includes(e.type)) return { result: "ignored" as const };
  if (e.payload.imported === true) return { result: "ignored" as const }; // 가져온 이벤트는 웹훅을 보내지 않는다
  const ws = await loadWorkspace(e.workspace_id);
  const hooks = (await adaptersOf(ws.id, "operator", null)).filter((a) => a.kind === "webhook" && Array.isArray(a.config.events) && (a.config.events as string[]).includes(e.type));
  if (!hooks.length) return { result: "no_webhook" as const };
  if (ws.locked_at) return { result: "ignored" as const };
  const owner = ws.owner_account_id ? must(await db().from("accounts").select("locale").eq("id", ws.owner_account_id).maybeSingle()) as { locale: string } | null : null;
  const L = memberLocale(owner?.locale);
  const p = e.payload as Record<string, unknown>;
  const isSend = e.type === "send.sent";
  const subject = String(p.subject ?? "");
  const contactId = isSend ? null : String(p.contact_id ?? e.aggregate_id);
  const { row, created } = await createNotification({
    workspace_id: ws.id, type: e.type, audience: "operator", conversation_id: null, recipient_account_id: ws.owner_account_id, recipient_contact_id: contactId,
    payload: {
      batch_key: `send:${e.id}`, workspace_name: ws.name, locale: L,
      title: isSend ? t(L, "webhook.send.sent", { subject }) : t(L, p.off ? "webhook.send.prefOff" : "webhook.send.prefOn", { channel: t(L, p.channel === "sms" ? "send.channel.sms" : "send.channel.mail") }),
      lines: isSend ? [t(L, "webhook.send.sentLine", { sent: Number(p.sent ?? 0), skipped: Number(p.skipped ?? 0), failed: Number(p.failed ?? 0) })] : [String(p.via ?? "")].filter(Boolean),
      url: isSend ? `${sendBaseUrl()}/console/${ws.slug}/s/${e.aggregate_id}` : `${baseUrl()}/console/${ws.slug}/contacts/${contactId}`,
      send_id: isSend ? e.aggregate_id : "", channel: String(p.channel ?? ""), off: p.off === true ? "true" : "false", via: String(p.via ?? ""), started_via: "",
    },
  });
  if (!created) return { result: "duplicate" as const };
  return { result: "sent" as const, deliveries: await deliver(row, hooks.map((a) => ({ adapter: a, target: {} })), deps) };
}
