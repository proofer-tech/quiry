// 매뉴얼 원고 검사: 목차(src/lib/manual.ts)의 모든 장이 두 언어로 있는지, 두 언어의 뼈대(제목 수, 표, 코드 블록, 링크)가 같은지,
// /docs/ 링크가 있는 장을 가리키는지, 장 안 링크(#)가 있는 h2 를 가리키는지, index 가 모든 장을 가리키는지 본다. 실행: pnpm manual:check
import { readFileSync, readdirSync } from "node:fs";

const DIR = "src/manual";
const src = readFileSync("src/lib/manual.ts", "utf8");
const groups = /MANUAL_GROUPS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(src)[1];
const slugs = ["index", ...[...groups.matchAll(/slugs: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]))];
const LOCALES = ["ko", "en"];
const errors = [];
const read = (s, l) => { try { return readFileSync(`${DIR}/${s}.${l}.md`, "utf8"); } catch { errors.push(`${s}.${l}.md 가 없어요`); return ""; } };
const links = (md) => [...md.matchAll(/\]\(\/(?:en\/)?(docs[^)#]*)/g)].map((m) => m[1].replace(/^docs\/?/, "") || "index");
// src/lib/manual-md.tsx 의 anchor 와 같은 규칙
const anchor = (t) => t.replace(/\[([^\]]+)\]\([^)]+\)|\*\*|`/g, "$1").toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").trim().replace(/ +/g, "-");
const shape = (md) => ({
  h1: (md.match(/^# /gm) ?? []).length, h2: (md.match(/^## /gm) ?? []).length, h3: (md.match(/^### /gm) ?? []).length,
  table: (md.match(/^\|---/gm) ?? []).length, code: (md.match(/^```/gm) ?? []).length, note: (md.match(/^> /gm) ?? []).length,
  links: links(md).join(","),
});

for (const s of slugs) {
  const docs = LOCALES.map((l) => read(s, l));
  docs.forEach((md, i) => {
    const name = `${s}.${LOCALES[i]}.md`;
    if (md && !/^# .+/.test(md)) errors.push(`${name}: 첫 줄이 "# 제목"이 아니에요`);
    if ((md.match(/^```/gm) ?? []).length % 2) errors.push(`${name}: 코드 블록이 닫히지 않았어요`);
    const ids = [...md.matchAll(/^## (.+)$/gm)].map((m) => anchor(m[1]));
    for (const [, h] of md.matchAll(/\]\(#([^)]*)\)/g)) if (!ids.includes(h)) errors.push(`${name}: 없는 제목을 가리켜요 (#${h})`);
    for (const t of links(md)) if (!slugs.includes(t)) errors.push(`${name}: 없는 장을 가리켜요 (/docs/${t})`);
  });
  const [a, b] = docs.map(shape);
  for (const k of Object.keys(a)) if (docs[0] && docs[1] && a[k] !== b[k]) errors.push(`${s}: ko 와 en 의 ${k} 가 달라요 (${a[k]} / ${b[k]})`);
}
for (const l of LOCALES) {
  const idx = links(read("index", l));
  for (const s of slugs) if (s !== "index" && !idx.includes(s)) errors.push(`index.${l}.md 가 ${s} 장을 가리키지 않아요`);
}
for (const f of readdirSync(DIR)) {
  const m = /^(.+)\.(ko|en)\.md$/.exec(f);
  if (m && !slugs.includes(m[1])) errors.push(`${f}: 목차(src/lib/manual.ts)에 없는 장이에요`);
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`manual:check 통과 (장 ${slugs.length}개, 언어 ${LOCALES.length}개)`);
