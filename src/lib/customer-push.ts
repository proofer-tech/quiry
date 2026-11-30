import "server-only";
// 고객 앱 알림 발송. 구독 저장과 해지는 customer.ts(savePush, dropPush, logout)
import { db, must } from "./db";
import { replyPush } from "./customer-core";
import { sendWebPush } from "./notify/adapters/web_push";

// 운영자 공개 답장이 나가면 이 문의의 고객 계정 구독으로 바로 보낸다. 문의 연락처와 이어진 계정은 문의함(loadAccount)과 같은 기준이다
// ponytail: 답장마다 즉시 발송. 알림 로그(deliveries)에는 남기지 않는다. 필요해지면 notifications 에 audience contact 행으로 기록
export async function pushReply(conv: { id: string; contact_id: string; widget_id: string | null }, body: string, send = sendWebPush) {
  if (!conv.widget_id) return { sent: 0 };
  const site = must(await db().from("widgets").select("page_slug,name,display_name,show_in_app").eq("id", conv.widget_id).maybeSingle()) as { page_slug: string | null; name: string; display_name: string | null; show_in_app: boolean } | null;
  if (!site || !site.show_in_app || !site.page_slug) return { sent: 0 };
  const merged = (must(await db().from("customer_contacts").select("account_id").eq("contact_id", conv.contact_id)) as { account_id: string }[]).map((r) => r.account_id);
  const emails = (must(await db().from("contact_identities").select("value").eq("contact_id", conv.contact_id).eq("kind", "email")) as { value: string }[]).map((r) => r.value);
  const byMail = emails.length ? (must(await db().from("customer_emails").select("account_id").in("email", emails)) as { account_id: string }[]).map((r) => r.account_id) : [];
  const accounts = [...new Set([...merged, ...byMail])];
  if (!accounts.length) return { sent: 0 };
  const subs = must(await db().from("customer_push_subs").select("id,subscription").in("account_id", accounts)) as { id: string; subscription: { endpoint: string; keys: { p256dh: string; auth: string } } }[];
  const msg = replyPush({ ...site, page_slug: site.page_slug }, conv.id, body);
  let sent = 0;
  for (const x of subs) {
    const r = await send(x.subscription, msg);
    if (r.status === "sent") sent++;
    if (r.error === "subscription_gone") await db().from("customer_push_subs").delete().eq("id", x.id);
  }
  return { sent };
}
