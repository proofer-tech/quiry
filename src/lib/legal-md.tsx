import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Fragment, type ReactNode } from "react";
import { LEGAL, fmtLegalDate, type LegalKey } from "./legal";
import { t, type Locale } from "./i18n";

// 약관 본문(src/legal/*.ko.md)을 읽어 그리는 작은 마크다운 변환. 제목(##, ###), 문단, 목록(번호, 글머리, 한 단계 중첩), 표, **굵게**, {{키:제안값}} 만 쓴다.
// ponytail: 문서가 이 범위를 넘으면(링크, 인용, 코드 블록) 그때 라이브러리를 들인다.

export type Item = { text: string; sub: string[] };
export type Block =
  | { t: "h2" | "h3" | "p"; text: string }
  | { t: "ul" | "ol"; items: Item[] }
  | { t: "table"; head: string[]; rows: string[][] };

const cache = new Map<string, string>();
export function readLegalFile(name: string) {
  let s = cache.get(name);
  if (s === undefined) { s = readFileSync(join(process.cwd(), "src/legal", name), "utf8"); cache.set(name, s); }
  return s;
}

const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

export function parseMd(md: string): Block[] {
  const out: Block[] = [];
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (l.startsWith("### ")) { out.push({ t: "h3", text: l.slice(4).trim() }); continue; }
    if (l.startsWith("## ")) { out.push({ t: "h2", text: l.slice(3).trim() }); continue; }
    if (l.startsWith("# ")) continue;
    if (l.startsWith("|")) {
      const head = cells(l); const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].startsWith("|")) rows.push(cells(lines[i++]));
      i--;
      out.push({ t: "table", head, rows });
      continue;
    }
    const m = /^(\d+\.|-) (.*)$/.exec(l);
    if (m) {
      const items: Item[] = [{ text: m[2], sub: [] }];
      const ordered = m[1] !== "-";
      while (i + 1 < lines.length) {
        const n = lines[i + 1];
        const s = /^ {2,}- (.*)$/.exec(n), x = /^(\d+\.|-) (.*)$/.exec(n);
        if (s) items[items.length - 1].sub.push(s[1]);
        else if (x && (x[1] !== "-") === ordered) items.push({ text: x[2], sub: [] });
        else break;
        i++;
      }
      out.push({ t: ordered ? "ol" : "ul", items });
      continue;
    }
    let p = l.trim();
    while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#|\||\d+\. |- )/.test(lines[i + 1])) p += " " + lines[++i].trim();
    out.push({ t: "p", text: p });
  }
  return out;
}

const TOKEN = /\{\{(\w+)(?::([^}]*))?\}\}/g;

/** 설정값이 있으면 글자로, 없으면 노란 칩(제안값 또는 "미정") */
function tokenNode(key: string, proposed: string | undefined, locale: Locale): ReactNode {
  const v = (LEGAL as unknown as Record<string, string>)[key as LegalKey];
  if (v) return /EffectiveDate$/.test(key) ? fmtLegalDate(v, locale) : v;
  return <span className="tbd">{proposed || t(locale, "legal.tbd")}</span>;
}

export function inline(text: string, locale: Locale): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0, n = 0;
  const flush = (s: string) => {
    s.split(/(\*\*[^*]+\*\*)/).forEach((x) => {
      if (/^\*\*[^*]+\*\*$/.test(x)) parts.push(<b key={n++}>{x.slice(2, -2)}</b>);
      else if (x) parts.push(x);
    });
  };
  for (const m of text.matchAll(TOKEN)) {
    flush(text.slice(last, m.index));
    parts.push(<Fragment key={n++}>{tokenNode(m[1], m[2], locale)}</Fragment>);
    last = m.index + m[0].length;
  }
  flush(text.slice(last));
  return parts;
}

/** 복사용: 설정값으로 채운 평문. 값이 없으면 제안값, 그것도 없으면 "[ ]" */
export const resolveText = (md: string) => md.replace(TOKEN, (_, k: string, p?: string) => (LEGAL as unknown as Record<string, string>)[k] || p || "[ ]");
