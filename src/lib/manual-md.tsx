import "server-only";
import type { ReactNode } from "react";
import { parseMd, type Block } from "./legal-md";

// 매뉴얼 원고용 마크다운. 약관 변환(parseMd: 제목, 문단, 목록, 표)에 코드 블록, 안내 상자("> "로 시작하는 한 줄), 링크, `코드`를 더한다.
export type MBlock = Block | { t: "code"; text: string } | { t: "note"; text: string };

export function parseManual(md: string): MBlock[] {
  const out: MBlock[] = [];
  md.split(/^```[a-z]*\n([\s\S]*?)^```$/m).forEach((part, i) => {
    if (i % 2) { out.push({ t: "code", text: part.replace(/\n$/, "") }); return; }
    for (const b of parseMd(part)) out.push(b.t === "p" && b.text.startsWith("> ") ? { t: "note", text: b.text.slice(2) } : b);
  });
  return out;
}

// 백틱은 \x60 으로 쓴다(i18n:check 의 주석 스캐너가 정규식 속 백틱을 템플릿 문자열로 읽는다)
const INLINE = /(\*\*[^*]+\*\*|\x60[^\x60]+\x60|\[[^\]]+\]\([^)]+\))/;

/** href: 원고의 링크 주소를 화면 주소로 바꾼다(언어 접두사) */
export function inlineManual(text: string, href: (url: string) => string): ReactNode {
  return text.split(INLINE).map((x, n) => {
    if (/^\*\*[^*]+\*\*$/.test(x)) return <b key={n}>{x.slice(2, -2)}</b>;
    if (/^\x60[^\x60]+\x60$/.test(x)) return <code key={n}>{x.slice(1, -1)}</code>;
    const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(x);
    if (m) { const ext = /^https?:/.test(m[2]); return <a key={n} href={href(m[2])} {...(ext ? { target: "_blank", rel: "noopener" } : {})}>{m[1]}</a>; }
    return x;
  });
}

/** h2 의 id. 원고의 (#제목-이렇게) 링크가 여기로 온다. 규칙을 바꾸면 scripts/manual-check.mjs 도 같이 바꾼다 */
export const anchor = (text: string) => plain(text).toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").trim().replace(/ +/g, "-");

/** 설명 글(메타 description): 첫 문단에서 마크다운 표시를 뗀다 */
export const plain = (text: string) => text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\x60([^\x60]+)\x60/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
