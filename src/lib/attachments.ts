// messages.attachments 의 종류. 종류를 늘릴 때는 DB 의 message_attachments_valid() 와 같이 늘린다.
// body 는 늘 사람이 읽는 평문이고(검색, 미리보기, 알림), 화면이 모르는 종류는 그리지 않는다.
export type Attachment = { type: "faq"; q: string; a?: string }
  | { type: "link"; url: string; title?: string; description?: string; image?: string; site?: string; favicon?: string }
  | { type: "image"; path: string; name: string; size: number; mime: string; width?: number; height?: number; url?: string }
  | { type: "file"; path: string; name: string; size: number; mime: string; url?: string };

export const faqOf = (m: { attachments?: Attachment[] | null }) => m.attachments?.find((x) => x.type === "faq") ?? null;

export const linkOf = (m: { attachments?: Attachment[] | null }) => m.attachments?.find((x) => x.type === "link") ?? null;

// 첨부만 보낸 메시지의 body 평문("사진 2장", "파일: 주문서_1127.pdf", 혼합은 "사진 2장, 파일: a.pdf"). 만드는 곳은 여기 한 군데다.
export function attachmentSummary(atts: Attachment[]): string {
  const imgs = atts.filter((a) => a.type === "image").length;
  const files = atts.filter((a): a is Extract<Attachment, { type: "file" }> => a.type === "file");
  const parts: string[] = [];
  if (imgs) parts.push(`사진 ${imgs}장`);
  if (files.length) parts.push(`파일: ${files[0].name}${files.length > 1 ? ` 외 ${files.length - 1}개` : ""}`);
  return parts.join(", ");
}

// 첨부가 body 요약과 같은 평문뿐이면 화면은 요약 글을 또 그리지 않는다.
export const bodyIsSummary = (m: { body: string; attachments?: Attachment[] | null }) => !!m.attachments?.length && m.body === attachmentSummary(m.attachments);
