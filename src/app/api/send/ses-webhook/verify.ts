import { createVerify } from "node:crypto";

// SNS 메시지 서명 확인과 SES 이벤트 해석. 시험이 DB 와 네트워크 없이 부를 수 있게 라우트와 따로 둔다.
export const SNS_HOST = "sns.ap-northeast-2.amazonaws.com";
export type Sns = { Type: string; MessageId: string; TopicArn: string; Message: string; Timestamp: string; SignatureVersion: string; Signature: string; SigningCertURL: string; Subject?: string; Token?: string; SubscribeURL?: string };

const FIELDS: Record<string, string[]> = {
  Notification: ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"],
  SubscriptionConfirmation: ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"],
  UnsubscribeConfirmation: ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"],
};
export const hostOk = (u: string, path?: RegExp) => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname === SNS_HOST && (!path || path.test(x.pathname)); } catch { return false; } };
export const stringToSign = (m: Sns) => (FIELDS[m.Type] ?? []).filter((k) => (m as Record<string, unknown>)[k] !== undefined).map((k) => `${k}\n${(m as Record<string, unknown>)[k]}\n`).join("");

// 토픽, 인증서 주소, 서명을 모두 확인한다. 인증서는 getCert 로 받는다(시험에서 바꿔 끼운다).
export async function verifySns(m: Sns, topic: string, getCert: (url: string) => Promise<string>): Promise<boolean> {
  if (!topic || m.TopicArn !== topic || !FIELDS[m.Type]) return false;
  if (!hostOk(m.SigningCertURL, /\.pem$/)) return false;
  const alg = m.SignatureVersion === "1" ? "RSA-SHA1" : m.SignatureVersion === "2" ? "RSA-SHA256" : "";
  if (!alg || !m.Signature) return false;
  try { return createVerify(alg).update(stringToSign(m)).verify(await getCert(m.SigningCertURL), m.Signature, "base64"); } catch { return false; }
}

// SES 이벤트의 tenant 이름: mail.tenant.tenantName, mail.tenant(문자열), mail.tags["ses:tenant"] 순으로 찾는다.
export function sesTenant(ev: Record<string, any>): string | undefined { // eslint-disable-line @typescript-eslint/no-explicit-any
  const m = ev.mail ?? {};
  const t = typeof m.tenant === "object" && m.tenant ? m.tenant : {};
  const tag = m.tags?.["ses:tenant"];
  const v = t.tenantName ?? (typeof m.tenant === "string" ? m.tenant : undefined) ?? (Array.isArray(tag) ? tag[0] : tag);
  return typeof v === "string" ? v : undefined;
}

export type Action =
  | { op: "track"; id: string; kind: "delivered" | "opened" | "clicked" | "bounced" | "complained"; at: Date; url?: string }
  | { op: "tenant"; paused: boolean; reason: string; name?: string; id?: string; arn?: string; at: Date }
  | { op: "noop" };
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const TENANT: Record<string, boolean> = { "Sending Status Disabled": true, "Sending Status Enabled": false, "Advisor Recommendation Status Open": true, "Advisor Recommendation Status Resolved": false };

// SES 이벤트(SNS 로 오는 알림)와 EventBridge 이벤트(SNS 로 오거나 직접 호출)를 하나의 동작으로 바꾼다.
export function interpret(ev: Any): Action {
  const dt = ev["detail-type"] as string | undefined;
  if (dt) {
    if (!(dt in TENANT)) return { op: "noop" };
    const d: Any = ev.detail ?? {};
    const t: Any = typeof d.tenant === "object" && d.tenant ? d.tenant : {};
    const name = t.tenantName ?? t.name ?? d.tenantName ?? d["tenant-name"] ?? (typeof d.tenant === "string" ? d.tenant : undefined);
    const id = t.tenantId ?? t.id ?? d.tenantId ?? d["tenant-id"];
    const arn = t.tenantArn ?? t.arn ?? d.tenantArn ?? d["tenant-arn"];
    return { op: "tenant", paused: TENANT[dt], reason: TENANT[dt] ? dt : "", name, id, arn, at: new Date(ev.time ?? Date.now()) };
  }
  const type = ev.eventType ?? ev.notificationType;
  const id = ev.mail?.messageId as string | undefined;
  if (!id) return { op: "noop" };
  if (type === "Delivery") return { op: "track", id, kind: "delivered", at: new Date(ev.delivery?.timestamp ?? Date.now()) };
  if (type === "Bounce") return ev.bounce?.bounceType === "Permanent" ? { op: "track", id, kind: "bounced", at: new Date(ev.bounce?.timestamp ?? Date.now()) } : { op: "noop" };
  if (type === "Open") return { op: "track", id, kind: "opened", at: new Date(ev.open?.timestamp ?? Date.now()) };
  if (type === "Click") return { op: "track", id, kind: "clicked", at: new Date(ev.click?.timestamp ?? Date.now()), url: ev.click?.link };
  if (type === "Complaint") return { op: "track", id, kind: "complained", at: new Date(ev.complaint?.timestamp ?? Date.now()) };
  return { op: "noop" }; // Send, Reject, DeliveryDelay, Rendering Failure: ponytail: 발송 상태 열이 없어 저장하지 않는다
}
