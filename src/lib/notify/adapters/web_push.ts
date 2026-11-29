import "server-only";
import { sendNotification, setVapidDetails, type PushSubscription } from "web-push";
import { z } from "zod";
import { DEFAULT_LOCALE, t } from "../../i18n";
import type { Adapter, DeliveryResult } from "../types";

let configured = false;
function setup() {
  if (configured) return true;
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:info@proofer.tech", pub, priv);
  configured = true;
  return true;
}

// 운영자 어댑터와 고객 앱 푸시가 같이 쓰는 발송. 410, 404 는 구독이 사라진 것이라 호출 쪽이 지운다
export async function sendWebPush(sub: PushSubscription | undefined, msg: { title: string; body: string; url: string; tag: string }): Promise<DeliveryResult> {
  if (!setup()) return { status: "skipped", error: "vapid_not_configured" };
  if (!sub?.endpoint) return { status: "skipped", error: "no_subscription" };
  try {
    await sendNotification(sub, JSON.stringify(msg), { TTL: 60 * 60 * 24, urgency: "high" });
    return { status: "sent" };
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    return { status: "failed", error: code === 410 || code === 404 ? "subscription_gone" : String((e as Error).message).slice(0, 300) };
  }
}

// 웹 푸시 어댑터(운영자 브라우저, PWA). 대상은 브라우저가 준 PushSubscription JSON
export const webPushAdapter: Adapter = {
  kind: "web_push",
  label: t(DEFAULT_LOCALE, "notify.adapter.webPush"),
  configSchema: z.object({}).passthrough(),
  targetSchema: z.object({
    subscription: z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }).passthrough(),
  }).passthrough(),
  async send(n, target) {
    return sendWebPush(target.subscription as PushSubscription | undefined, {
      title: n.payload.title,
      body: n.payload.lines.join("\n").slice(0, 300),
      url: n.payload.url,
      tag: n.conversation_id ?? n.id,
    });
  },
};
