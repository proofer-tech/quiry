// 콘솔 답장창 Enter 판정. 한 줄이면 Enter 보내기, 여러 줄(줄바꿈이 있거나 크게 쓰기)이면 Ctrl/Cmd+Enter 만 보내기, 휴대폰은 늘 줄바꿈.
export type KeyIn = { key: string; shift: boolean; ctrl: boolean; meta: boolean; composing: boolean };

export const isMulti = (text: string, big: boolean) => big || text.includes("\n");

// "send" 면 기본 동작을 막고 보낸다. null 이면 브라우저 기본 동작(줄바꿈 포함)에 맡긴다
export function enterAction(e: KeyIn, multi: boolean, mobile: boolean): "send" | null {
  if (e.composing || e.key !== "Enter" || mobile) return null;
  if (e.ctrl || e.meta) return "send";
  return multi || e.shift ? null : "send";
}
