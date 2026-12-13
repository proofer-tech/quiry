import "server-only";
import { db, must, type EventRow } from "../db";
import { t } from "../i18n";
import { memberLocale } from "../locale";
import { baseUrl } from "../base-url";
import { adaptersOf, createNotification, defaultDeps, deliver, loadWorkspace, type Deps } from "./core";

// 고객 정보 변경(contact.updated): 멤버 메일과 푸시에는 보내지 않고, 이 이벤트를 켠 웹훅에만 바로 보낸다.
// 같은 이벤트가 두 번 와도 한 번만 보낸다: 이벤트 id 를 batch_key 로 알림을 먼저 찾는다(createNotification 은 대화 없는 알림을 거르지 않는다).
export async function onContactUpdatedWebhook(e: EventRow, deps: Deps = defaultDeps) {
  if (e.type !== "contact.updated" || e.payload.imported === true) return { result: "ignored" as const };
  const ws = await loadWorkspace(e.workspace_id);
  const hooks = (await adaptersOf(ws.id, "operator", null)).filter((a) => a.kind === "webhook" && Array.isArray(a.config.events) && (a.config.events as string[]).includes(e.type));
  if (!hooks.length) return { result: "no_webhook" as const };
  if (ws.locked_at) return { result: "ignored" as const };
  const contactId = String(e.payload.contact_id ?? e.aggregate_id);
  const key = `contact_updated:${e.id}`;
  const dup = must(await db().from("notifications").select("id").eq("workspace_id", ws.id).eq("type", e.type).eq("recipient_contact_id", contactId).eq("payload->>batch_key", key).limit(1)) as { id: string }[];
  if (dup.length) return { result: "duplicate" as const };
  const owner = ws.owner_account_id ? must(await db().from("accounts").select("locale").eq("id", ws.owner_account_id).maybeSingle()) as { locale: string } | null : null;
  const L = memberLocale(owner?.locale);
  const changed = Array.isArray(e.payload.changed) ? (e.payload.changed as unknown[]).map(String) : [];
  const { row } = await createNotification({
    workspace_id: ws.id, type: e.type, audience: "operator", conversation_id: null, recipient_account_id: ws.owner_account_id, recipient_contact_id: contactId,
    payload: {
      batch_key: key, workspace_name: ws.name, locale: L, title: t(L, "webhook.contact.updated"), lines: [changed.join(", ")].filter(Boolean),
      url: `${baseUrl()}/console/${ws.slug}/contacts/${contactId}`, changed: changed.join(","), actor: String(e.actor?.type ?? ""), started_via: "",
    },
  });
  return { result: "sent" as const, deliveries: await deliver(row, hooks.map((a) => ({ adapter: a, target: {} })), deps) };
}
