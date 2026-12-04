// 상담원 답장 판정. sender_type 이 operator 인 메시지만 상담원 답장이다. bot(자동응답)과 system 은 답장이 아니다.
export type Msg = { sender_type: string; created_at: string };

export const isAgentReply = (m: { sender_type: string }) => m.sender_type === "operator";

// 고객 첫 메시지에서 상담원 첫 답장까지 걸린 시간(ms). 답장이 없으면 null. bot 은 건너뛴다. 메시지는 시간순이어야 한다
export function firstReplyGap(ms: Msg[]): number | null {
  const c0 = ms.find((m) => m.sender_type === "contact");
  const o0 = c0 && ms.find((m) => isAgentReply(m) && m.created_at > c0.created_at);
  return c0 && o0 ? Date.parse(o0.created_at) - Date.parse(c0.created_at) : null;
}

// 답장 필요: 마지막 contact/operator 메시지가 contact 이면 true. bot 은 건너뛴다(고객 질문 + bot 뿐이면 계속 답장 필요)
export const needsReply = (ms: Msg[]) => ms.filter((m) => m.sender_type === "contact" || isAgentReply(m)).at(-1)?.sender_type === "contact";

// 목록 미리보기: 마지막 contact 또는 operator 메시지(bot 제외)
export const previewMessage = <T extends Msg>(ms: T[]) => ms.filter((m) => m.sender_type === "contact" || isAgentReply(m)).at(-1) ?? null;
