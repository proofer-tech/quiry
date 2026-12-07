import "server-only";
import { randomInt } from "node:crypto";
import { db, must, rpc } from "../db";
import { baseUrl } from "../base-url";

// 답변 알림 끄기(고객). 끄는 단위는 둘이다: 문의 하나(conversation_notify_off, 메일과 문자 모두), 채널 전체(contact_identities.notify).
// 알림을 꺼도 답변은 문의에 남는다. 발송 전 확인은 notify/contact.ts 의 runContactJob 이 한다.

export type OffChannel = "email" | "sms";
export type OffVia = "mail_link" | "sms_link" | "widget";

const ALPHA = "abcdefghijkmnpqrstuvwxyz23456789"; // 헷갈리는 글자(l, o, 0, 1) 뺌
const CODE_LEN = 6; // 문자 90바이트 안에 두 주소가 들어가도록 짧게(32^6 가지, 값이 없고 문의 하나를 끌 뿐이라 추측해도 피해가 작다)
const CODE_TTL_MS = 60 * 24 * 3600 * 1000;
export const OFF_CODE_RE = /^[a-z0-9]{6}$/;
export const offVia = (channel: OffChannel): OffVia => (channel === "sms" ? "sms_link" : "mail_link");
// 끄기 주소: 메일 아래 링크와 문자가 같은 주소를 쓴다(짧은 주소 quiry.me/n/<코드>)
export const offUrl = (code: string) => `${baseUrl()}/n/${code}`;

// 알림을 보낼 때 그 문의 몫의 끄기 주소를 만든다(고객이 누를 때까지 60일). 코드는 값 없이 무작위라 주소가 새도 연락처가 드러나지 않는다.
export async function issueOffCode(o: { ws: string; conv: string; contact: string; channel: OffChannel }): Promise<string> {
  const code = Array.from({ length: CODE_LEN }, () => ALPHA[randomInt(ALPHA.length)]).join("");
  must(await db().from("notify_off_codes").insert({
    code, workspace_id: o.ws, conversation_id: o.conv, contact_id: o.contact, channel: o.channel,
    expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
  }).select("code").single());
  return code;
}

export type OffCode = { code: string; ws: string; conv: string; contact: string; channel: OffChannel };
export async function readOffCode(code: string): Promise<OffCode | null> {
  if (!OFF_CODE_RE.test(code)) return null;
  const r = must(await db().from("notify_off_codes").select("workspace_id,conversation_id,contact_id,channel,expires_at").eq("code", code).maybeSingle()) as
    { workspace_id: string; conversation_id: string; contact_id: string; channel: OffChannel; expires_at: string } | null;
  if (!r || Date.parse(r.expires_at) <= Date.now()) return null;
  return { code, ws: r.workspace_id, conv: r.conversation_id, contact: r.contact_id, channel: r.channel };
}

// 그 문의의 답변 알림이 꺼져 있는지
export async function isConvOff(convId: string): Promise<boolean> {
  const r = must(await db().from("conversation_notify_off").select("conversation_id").eq("conversation_id", convId).maybeSingle());
  return !!r;
}

export const muteConversation = (conv: string, via: OffVia) => rpc<boolean>("cmd_conversation_notify_off", { p_conversation: conv, p_via: via });
export const unmuteConversation = (conv: string, via: OffVia) => rpc<boolean>("cmd_conversation_notify_on", { p_conversation: conv, p_via: via });
export const setChannel = (contact: string, kind: "email" | "phone", on: boolean, via: OffVia) =>
  rpc<boolean>("cmd_contact_notify_channel", { p_contact: contact, p_kind: kind, p_on: on, p_via: via });

// 위젯 내 정보에 보이는 끈 문의 목록(제목은 고객의 첫 메시지)
export async function offList(contactId: string) {
  const rows = must(await db().from("conversation_notify_off").select("conversation_id,via,created_at").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(50)) as
    { conversation_id: string; via: OffVia; created_at: string }[];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.conversation_id);
  const ms = must(await db().from("messages").select("conversation_id,body").in("conversation_id", ids).eq("sender_type", "contact").eq("kind", "message").order("created_at").limit(500)) as { conversation_id: string; body: string }[];
  const first = new Map<string, string>();
  for (const m of ms) if (!first.has(m.conversation_id)) first.set(m.conversation_id, String(m.body ?? "").split("\n")[0].slice(0, 80));
  return rows.map((r) => ({ conversation_id: r.conversation_id, via: r.via, at: r.created_at, title: first.get(r.conversation_id) ?? "" }));
}
