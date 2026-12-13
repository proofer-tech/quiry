// messages.attachments 의 종류. 종류를 늘릴 때는 DB 의 message_attachments_valid() 와 같이 늘린다.
// body 는 늘 사람이 읽는 평문이고(검색, 미리보기, 알림), 화면이 모르는 종류는 그리지 않는다.
export type Attachment = { type: "faq"; q: string; a?: string }
  | { type: "link"; url: string; title?: string; description?: string; image?: string; site?: string; favicon?: string }
  | { type: "image"; path: string; name: string; size: number; mime: string; width?: number; height?: number; url?: string }
  | { type: "file"; path: string; name: string; size: number; mime: string; url?: string };

export const faqOf = (m: { attachments?: Attachment[] | null }) => m.attachments?.find((x) => x.type === "faq") ?? null;

export const linkOf = (m: { attachments?: Attachment[] | null }) => m.attachments?.find((x) => x.type === "link") ?? null;

import { LOCALES, t, tn, type Locale } from "./i18n";

// 첨부만 보낸 메시지의 body 평문("사진 2장", "파일: 주문서_1127.pdf", 혼합은 "사진 2장, 파일: a.pdf"). 만드는 곳은 여기 한 군데다.
// body 는 DB 에 평문으로 저장되므로 저장하는 순간의 언어로 만든다(위젯은 고객 언어, 콘솔은 운영자 언어, MCP 는 en).
// 이미 저장된 글은 바뀌지 않고, 비교는 모든 언어의 요약과 견준다(isSummary).
export function attachmentSummary(atts: Attachment[], locale: Locale = "ko"): string {
  const imgs = atts.filter((a) => a.type === "image").length;
  const files = atts.filter((a): a is Extract<Attachment, { type: "file" }> => a.type === "file");
  const parts: string[] = [];
  if (imgs) parts.push(tn(locale, "att.summary.images", imgs));
  if (files.length) parts.push(t(locale, "att.summary.file", { name: files[0].name }) + (files.length > 1 ? t(locale, "att.summary.more", { count: files.length - 1 }) : ""));
  return parts.join(", ");
}

// 첨부가 body 요약과 같은 평문뿐이면 화면은 요약 글을 또 그리지 않는다.
export const bodyIsSummary = (m: { body: string; attachments?: Attachment[] | null }) => !!m.attachments?.length && isSummary(m.body, m.attachments);
// body 가 이 첨부의 요약인지(저장 언어와 무관하게)
export const isSummary = (body: string, atts: Attachment[]) => LOCALES.some((l) => body === attachmentSummary(atts, l));

// 옛 저장 형식: contact 한 건에 faq 첨부 {q, a} 가 같이 들어 있다. 화면은 고객 질문 + 자동응답(bot) 두 줄로 나눠 보인다(저장은 그대로).
// 새 형식(contact 는 a 없음, bot 이 따로 저장)과 그 밖의 메시지는 그대로 한 줄이다.
export function splitLegacyFaq<M extends { sender_type: string; body: string; attachments?: Attachment[] | null }>(m: M): [M] | [M, M] {
  const fq = m.sender_type === "contact" ? faqOf(m) : null;
  if (!fq || !fq.a) return [m];
  const rest = (m.attachments ?? []).filter((x) => x.type !== "faq");
  return [
    { ...m, body: fq.q || m.body, attachments: [{ type: "faq", q: fq.q }, ...rest] },
    { ...m, sender_type: "bot", body: fq.a, attachments: [{ type: "faq", q: fq.q, a: fq.a }] },
  ];
}

// 위젯 첫 메시지처럼 첨부를 메시지를 만든 뒤에 붙일 때 내는 이벤트(internal). 같은 입력은 같은 이벤트라 두 번 받아도 결과가 같다
export const messageUpdatedArgs = (wsId: string, contactId: string, conversationId: string, messageId: string, attachments: Attachment[]) => ({
  p_ws: wsId, p_type: "message.updated", p_agg_type: "conversation", p_agg_id: conversationId, p_actor: { type: "contact", id: contactId },
  p_payload: { conversation_id: conversationId, contact_id: contactId, message_id: messageId, attachments, visibility: "internal" },
});
