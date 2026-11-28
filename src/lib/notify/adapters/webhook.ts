import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import type { Adapter } from "../types";

export const signWebhook = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");

// 웹훅 어댑터: 임의 URL 로 서명된 JSON. 슬랙 수신 웹훅이면 {text} 형식으로 보낸다.
// 받는 쪽 검증: hex(HMAC-SHA256(secret, 원문 body)) == 헤더 x-quiry-signature
export const webhookAdapter: Adapter = {
  kind: "webhook",
  label: "웹훅",
  configSchema: z.object({ url: z.string().url(), secret: z.string().min(16) }).passthrough(),
  targetSchema: z.object({ url: z.string().url().optional() }).passthrough(),
  async send(n, target, config) {
    const url = String(target.url ?? config.url ?? "");
    const secret = String(config.secret ?? "");
    if (!url) return { status: "skipped", error: "no_url" };
    const slack = /^https:\/\/hooks\.slack\.com\//.test(url);
    const body = slack
      ? JSON.stringify({ text: `*${n.payload.title}*\n${n.payload.lines.map((l) => `> ${l.replace(/\n/g, "\n> ")}`).join("\n")}\n<${n.payload.url}|열기>` })
      : JSON.stringify({
          id: n.id,
          type: n.type,
          audience: n.audience,
          workspace_id: n.workspace_id,
          conversation_id: n.conversation_id,
          title: n.payload.title,
          lines: n.payload.lines,
          url: n.payload.url,
          sent_at: new Date().toISOString(),
        });
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-quiry-signature": secret ? signWebhook(secret, body) : "", "x-quiry-notification": n.id },
        body,
        signal: AbortSignal.timeout(8000),
      });
      return res.ok ? { status: "sent" } : { status: "failed", error: `http_${res.status}` };
    } catch (e) {
      return { status: "failed", error: String((e as Error).message).slice(0, 300) };
    }
  },
};
