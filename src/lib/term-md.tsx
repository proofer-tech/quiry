import { createElement as h, type ReactNode } from "react";

// 공개 약관 본문 마크다운(표, 번호 목록, 글머리 목록, 굵게, 기울임, 링크). 문자열을 React 요소로만 만들어서 HTML 직접 입력은 이스케이프된다.
// ponytail: 필요한 문법만 직접 해석한다(중첩 목록, 코드, 이미지 없음). 더 필요하면 marked 같은 파서를 붙인다.
const SAFE = /^(https?:|mailto:)/i;
export function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*([^*\s][^*\n]*?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let i = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(s))) {
    if (m.index > i) out.push(s.slice(i, m.index));
    if (m[1] !== undefined) out.push(h("strong", { key: k++ }, inline(m[1])));
    else if (m[2] !== undefined) out.push(h("em", { key: k++ }, inline(m[2])));
    else if (SAFE.test(m[4])) out.push(h("a", { key: k++, href: m[4], rel: "noopener noreferrer", target: m[4][0] === "m" ? undefined : "_blank" }, m[3]));
    else out.push(m[0]); // 허용하지 않는 scheme 은 일반 텍스트
    i = m.index + m[0].length;
  }
  if (i < s.length) out.push(s.slice(i));
  return out;
}

const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const OL = /^\s*\d+[.)]\s+(.*)$/, UL = /^\s*[-*]\s+(.*)$/;

export function MdBlock({ text }: { text: string }) {
  const L = text.split("\n");
  const out: ReactNode[] = [];
  let i = 0, k = 0;
  while (i < L.length) {
    if (L[i].includes("|") && i + 1 < L.length && L[i + 1].includes("-") && SEP.test(L[i + 1])) {
      const head = cells(L[i]);
      const rows: string[][] = [];
      i += 2;
      while (i < L.length && L[i].includes("|")) rows.push(cells(L[i++]));
      out.push(h("div", { key: k++, className: "tbl" }, h("table", null,
        h("thead", null, h("tr", null, head.map((c, j) => h("th", { key: j }, inline(c))))),
        h("tbody", null, rows.map((r, j) => h("tr", { key: j }, head.map((_, n) => h("td", { key: n }, inline(r[n] ?? ""))))))))); 
      continue;
    }
    const re = OL.test(L[i]) ? OL : UL.test(L[i]) ? UL : null;
    if (re) {
      const items: string[] = [];
      while (i < L.length && re.test(L[i])) items.push(L[i++].match(re)![1]);
      out.push(h(re === OL ? "ol" : "ul", { key: k++ }, items.map((t, j) => h("li", { key: j }, inline(t)))));
      continue;
    }
    const p: string[] = [];
    while (i < L.length && !OL.test(L[i]) && !UL.test(L[i]) && !(L[i].includes("|") && i + 1 < L.length && SEP.test(L[i + 1]))) p.push(L[i++]);
    out.push(h("p", { key: k++ }, inline(p.join("\n"))));
  }
  return h("div", { className: "md" }, out);
}
