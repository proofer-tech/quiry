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

// FAQ 를 누르고 시작한 문의의 첫 메시지 머리말. 이 줄 다음 줄이 질문, 그 아래가 답변이다. 위젯은 이 메시지를 질문과 답변 한 쌍으로 그린다.
export const FAQ_MARK = "[FAQ]";
export function splitFaqMessage(body: string): { q: string; a: string } | null {
  if (!body.startsWith(FAQ_MARK + "\n")) return null;
  const rest = body.slice(FAQ_MARK.length + 1), i = rest.indexOf("\n");
  return i < 0 ? null : { q: rest.slice(0, i), a: rest.slice(i + 1) };
}
