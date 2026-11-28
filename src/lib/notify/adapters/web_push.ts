import "server-only";
import { sendNotification, setVapidDetails, type PushSubscription } from "web-push";
import { z } from "zod";
import { DEFAULT_LOCALE, t } from "../../i18n";
import type { Adapter } from "../types";

let configured = false;
function setup() {
  if (configured) return true;
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:info@proofer.tech", pub, priv);
  configured = true;
  return true;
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
    if (!setup()) return { status: "skipped", error: "vapid_not_configured" };
    const sub = target.subscription as PushSubscription | undefined;
    if (!sub?.endpoint) return { status: "skipped", error: "no_subscription" };
    const body = JSON.stringify({
      title: n.payload.title,
      body: n.payload.lines.join("\n").slice(0, 300),
      url: n.payload.url,
      tag: n.conversation_id ?? n.id,
    });
    try {
      await sendNotification(sub, body, { TTL: 60 * 60 * 24, urgency: "high" });
      return { status: "sent" };
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // 410, 404: 구독이 사라짐. 호출 쪽이 구독을 끈다
      return { status: "failed", error: code === 410 || code === 404 ? "subscription_gone" : String((e as Error).message).slice(0, 300) };
    }
  },
};
