import "server-only";
import { db, must, type EventRow } from "../db";
import { t } from "../i18n";
import { memberLocale } from "../locale";
import { baseUrl } from "../base-url";
import { adaptersOf, createNotification, defaultDeps, deliver, loadWorkspace, type Deps } from "./core";

// quiry link 고객 연결(contact.attributed): 멤버 메일과 푸시에는 보내지 않고, 이 이벤트를 켠 웹훅에만 바로 보낸다(설문 변경과 같은 방식).
export const LINK_WEBHOOK_EVENTS = ["contact.attributed"];
export async function onLinkWebhookEvent(e: EventRow, deps: Deps = defaultDeps) {
  if (!LINK_WEBHOOK_EVENTS.includes(e.type)) return { result: "ignored" as const };
  const ws = await loadWorkspace(e.workspace_id);
  const hooks = (await adaptersOf(ws.id, "operator", null)).filter((a) => a.kind === "webhook" && Array.isArray(a.config.events) && (a.config.events as string[]).includes(e.type));
  if (!hooks.length) return { result: "no_webhook" as const };
  if (ws.locked_at) return { result: "ignored" as const };
  const linkId = String(e.payload.link_id ?? "");
  const link = must(await db().from("links").select("name,hash,target_url").eq("id", linkId).maybeSingle()) as { name: string; hash: string; target_url: string } | null;
  const owner = ws.owner_account_id ? must(await db().from("accounts").select("locale").eq("id", ws.owner_account_id).maybeSingle()) as { locale: string } | null : null;
  const L = memberLocale(owner?.locale);
  const utm = (e.payload.utm ?? {}) as Record<string, string>;
  const contactId = String(e.payload.contact_id ?? e.aggregate_id);
  const { row, created } = await createNotification({
    workspace_id: ws.id, type: e.type, audience: "operator", conversation_id: null, recipient_account_id: ws.owner_account_id, recipient_contact_id: contactId,
    payload: {
      batch_key: `link:${e.id}`, workspace_name: ws.name, locale: L,
      title: t(L, "webhook.link.attributed", { name: link?.name ?? "" }),
      lines: [[utm.utm_source, utm.utm_medium, utm.utm_campaign].filter(Boolean).join(" · ")].filter(Boolean),
      url: `${baseUrl()}/console/${ws.slug}/contacts/${contactId}`, link_id: linkId, link_name: link?.name ?? "", click_id: String(e.payload.click_id ?? ""),
      via: String(e.payload.via ?? ""), touch: String(e.payload.touch ?? ""), utm, started_via: "",
    },
  });
  if (!created) return { result: "duplicate" as const };
  return { result: "sent" as const, deliveries: await deliver(row, hooks.map((a) => ({ adapter: a, target: {} })), deps) };
}
