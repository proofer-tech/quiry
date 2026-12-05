import "server-only";
import { rpc } from "./db";

// quiry link 고객 연결. 이동할 때 도착 주소에 붙은 qlk(클릭 id)를 설치 코드(w.js), form.quiry.me, quiry.me/c 가 30일 기억했다가
// 설문 제출, 대화 시작, identify 때 넘긴다. 처음 클릭과 마지막 클릭 둘까지 받는다. 같은 워크스페이스의 클릭만 붙는다(cmd_link_attribute 가 검사).

const ID = /^[A-Za-z0-9]{10,16}$/;
export type AttribVia = "form_submit" | "conversation_start" | "identify";

// "id" | "first,last" | [first, last] | { f, l } 를 받아 겹치지 않는 id 최대 2개로
export function parseQlk(v: unknown): string[] {
  let list: unknown[] = [];
  if (typeof v === "string") list = v.split(",");
  else if (Array.isArray(v)) list = v;
  else if (v && typeof v === "object") list = [(v as { f?: unknown }).f, (v as { l?: unknown }).l];
  const out: string[] = [];
  for (const x of list) {
    const s = typeof x === "string" ? x.trim() : "";
    if (ID.test(s) && !out.includes(s)) out.push(s);
    if (out.length === 2) break;
  }
  return out;
}

// 실패해도 본 동작(제출, 대화 시작)을 막지 않는다
export async function attributeClicks(wsId: string, contactId: string | null | undefined, qlk: unknown, via: AttribVia, ref: Record<string, unknown> = {}) {
  const ids = parseQlk(qlk);
  if (!ids.length || !contactId) return 0;
  try {
    return await rpc<number>("cmd_link_attribute", { p_ws: wsId, p_contact: contactId, p_clicks: ids, p_via: via, p_ref: ref });
  } catch (e) {
    console.error("link attribute", (e as Error).message);
    return 0;
  }
}
