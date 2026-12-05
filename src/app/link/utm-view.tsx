import { Fragment } from "react";
import { t, type Locale } from "@/lib/i18n";
import type { PairError } from "@/lib/link-utm";

// 쿼리, JSON 편집기의 색 입히기와 오류 자리 찾기(시안 LinkCreateQuery, LinkCreateRaw: 키 .k, 값 .s, 구두점 .p)

// 쿼리 글을 parseQuery 와 같은 규칙으로 나눈다. 주소 전체면 ? 앞은 흐리게, # 뒤는 버린 글로 둔다. 조각 순서가 키·값 순서다
type QSeg = { kind: "pre" | "sep" | "pair" | "rest"; text: string; index?: number };
function querySegments(text: string): QSeg[] {
  const out: QSeg[] = [];
  let s = text, rest = "";
  const lead = s.length - s.trimStart().length;
  const q = s.indexOf("?");
  if (q >= 0) { out.push({ kind: "pre", text: s.slice(0, q + 1) }); s = s.slice(q + 1); }
  else if (lead) { out.push({ kind: "pre", text: s.slice(0, lead) }); s = s.slice(lead); }
  const h = s.indexOf("#");
  if (h >= 0) { rest = s.slice(h); s = s.slice(0, h); }
  let n = 0;
  for (const part of s.split(/([&\n])/)) {
    if (part === "&" || part === "\n") out.push({ kind: "sep", text: part });
    else if (part.trim()) out.push({ kind: "pair", text: part, index: n++ });
    else if (part) out.push({ kind: "rest", text: part });
  }
  if (rest) out.push({ kind: "rest", text: rest });
  return out;
}

export function QueryView({ text, bad }: { text: string; bad: Set<number> }) {
  return <>{querySegments(text).map((g, i) => {
    if (g.kind === "pre" || g.kind === "rest") return <span key={i} className="p">{g.text}</span>;
    if (g.kind === "sep") return <span key={i} className="p">{g.text}</span>;
    const eq = g.text.indexOf("=");
    const body = eq < 0 ? <span className="k">{g.text}</span> : <><span className="k">{g.text.slice(0, eq)}</span>=<span className="s">{g.text.slice(eq + 1)}</span></>;
    return bad.has(g.index!) ? <span key={i} className="x">{body}</span> : <Fragment key={i}>{body}</Fragment>;
  })}{"\n"}</>;
}

// JSON 한 줄 색 입히기: 콜론 앞 글자는 키, 나머지 글자는 값, 괄호와 쉼표는 구두점
const TOK = /("(?:[^"\\\n]|\\.)*"?)(\s*:)?|([{}[\],:])|([^"{}[\],:]+)/g;
function jsonLine(line: string) {
  const out: React.ReactNode[] = [];
  let m: RegExpExecArray | null, i = 0;
  TOK.lastIndex = 0;
  while ((m = TOK.exec(line))) {
    if (m[0] === "") { TOK.lastIndex++; continue; }
    if (m[1] !== undefined) {
      if (m[2] !== undefined) out.push(<Fragment key={i++}><span className="k">{m[1]}</span>{m[2]}</Fragment>);
      else out.push(<span key={i++} className="s">{m[1]}</span>);
    } else if (m[3] !== undefined) out.push(<span key={i++} className="p">{m[3]}</span>);
    else out.push(<Fragment key={i++}>{m[4]}</Fragment>);
  }
  return out;
}

export function JsonView({ text, badLines }: { text: string; badLines: Set<number> }) {
  const lines = text.split("\n");
  return <>{lines.map((l, i) => (
    <Fragment key={i}>{badLines.has(i + 1) ? <span className="xl">{jsonLine(l)}{l ? null : " "}</span> : jsonLine(l)}{i < lines.length - 1 ? "\n" : null}</Fragment>
  ))}{"\n"}</>;
}

// JSON 글에서 키마다 처음 나온 줄(1부터)
export function jsonKeyLines(text: string) {
  const at = new Map<string, number>();
  text.split("\n").forEach((l, i) => {
    const re = /\x22((?:[^\x22\\]|\\.)*)\x22\s*:/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(l))) {
      // 이스케이프를 풀지 못하면 적힌 그대로 쓴다
      let k: string;
      try { k = JSON.parse('"' + m[1] + '"'); } catch { k = m[1]; }
      if (!at.has(k)) at.set(k, i + 1);
    }
  });
  return at;
}

export function errText(locale: Locale, e: PairError) {
  return t(locale, `link.console.err.${e.code}`, { key: e.key || "?" });
}
