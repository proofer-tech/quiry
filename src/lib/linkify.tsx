// 말풍선 본문의 http(s) URL을 링크로 그린다. 본문은 계속 평문이고 DB는 바꾸지 않는다.
// ponytail: ASCII 구간까지만 URL로 본다. 한글 경로가 든 주소는 퍼센트 인코딩 없이는 잘린다.
import type { ReactNode } from "react";

const URL_RE = /https?:\/\/[\x21-\x7e]+/g;
const STOP = /[<>"'`]/;

function trimUrl(raw: string): string {
  let u = raw;
  const cut = u.search(STOP);
  if (cut >= 0) u = u.slice(0, cut);
  for (;;) {
    const c = u[u.length - 1];
    if (c && ".,;:!?*]}".includes(c)) u = u.slice(0, -1);
    else if (c === ")" && (u.match(/\)/g)?.length ?? 0) > (u.match(/\(/g)?.length ?? 0)) u = u.slice(0, -1);
    else return u;
  }
}

/** 본문을 [문자열 | 링크 조각] 배열로 나눈다. 순수 함수라 테스트한다. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const url = trimUrl(m[0]);
    if (!/^https?:\/\/[^/]/i.test(url)) continue;
    const at = m.index!;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ text: url, href: url });
    last = at + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function linkify(text: string): ReactNode {
  const parts = splitLinks(text);
  if (!parts.some((p) => p.href)) return text;
  return parts.map((p, i) => p.href
    ? <a key={i} className="q-link" href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a>
    : p.text);
}
