// open({ message }) 로 넘어온 글을 입력칸에 채울 만큼만 걸러낸다. 글자로만 다루고(React 가 텍스트로 그린다) 문자열이 아니면 무시한다.
export const DRAFT_MAX = 500;
export function cleanDraft(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\r\n?/g, "\n").slice(0, DRAFT_MAX);
  return s.trim() ? s : null;
}
