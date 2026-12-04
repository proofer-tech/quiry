// 위젯 FAQ 검증. 개수 5, 질문 60자, 답변 500자(DB 의 widget_faq_valid 와 같은 기준)
export type Faq = { q: string; a: string }[];
export const FAQ_MAX = 5, FAQ_Q_MAX = 60, FAQ_A_MAX = 500;

// 올바르면 다듬은 배열, 아니면 null. 빈 항목은 버리고 순서는 유지한다.
export function parseFaq(v: unknown): Faq | null {
  if (!Array.isArray(v)) return null;
  const out: Faq = [];
  for (const e of v) {
    if (!e || typeof e !== "object") return null;
    const { q, a } = e as Record<string, unknown>;
    if (typeof q !== "string" || typeof a !== "string") return null;
    const tq = q.trim(), ta = a.trim();
    if (!tq && !ta) continue;
    if (!tq || !ta || [...tq].length > FAQ_Q_MAX || [...ta].length > FAQ_A_MAX) return null;
    out.push({ q: tq, a: ta });
  }
  return out.length > FAQ_MAX ? null : out;
}

// FAQ 하나를 저장할 한 쌍. 고객 질문(contact, a 없음)과 자동응답(bot, q 와 a)이다
export const faqPair = (f: { q: string; a: string }) => ({
  contact: { body: f.q, attachments: [{ type: "faq" as const, q: f.q }] },
  bot: { body: f.a, attachments: [{ type: "faq" as const, q: f.q, a: f.a }] },
});
