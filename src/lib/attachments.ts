// messages.attachments 의 종류. 종류를 늘릴 때는 DB 의 message_attachments_valid() 와 같이 늘린다.
// body 는 늘 사람이 읽는 평문이고(검색, 미리보기, 알림), 화면이 모르는 종류는 그리지 않는다.
export type Attachment = { type: "faq"; q: string; a: string }
  | { type: "link"; url: string; title?: string; description?: string; image?: string; site?: string; favicon?: string }
  | { type: "image"; path: string; name: string; size: number; mime: string; width?: number; height?: number }
  | { type: "file"; path: string; name: string; size: number; mime: string };

export const faqOf = (m: { attachments?: Attachment[] | null }) => m.attachments?.find((x) => x.type === "faq") ?? null;

export const linkOf = (m: { attachments?: Attachment[] | null }) => m.attachments?.find((x) => x.type === "link") ?? null;
