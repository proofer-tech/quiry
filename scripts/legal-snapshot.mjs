// 공개 약관 페이지의 화면 글자를 기준본으로 떠 두고, 다시 떠서 글자 단위로 비교한다.
//   node scripts/legal-snapshot.mjs snap  [--base URL] [--out 파일]   기준본을 쓴다
//   node scripts/legal-snapshot.mjs check [--base URL] [--in 파일]    다시 떠서 비교한다(다르면 종료코드 1)
// 기준본: scripts/fixtures/legal-baseline.json. 비교 대상은 본문(article), 머리 문구(판 날짜, 시행일),
// 이전 판 링크 목록, 탭, 목차, 안내 문구다. 노란 칩(span.tbd)은 [[칩:글자]]로 남긴다.
// 이관 검증(36ace056)이 운영 이관 뒤 같은 스크립트를 다시 돌린다.
import { JSDOM } from "jsdom";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DEFAULT_FILE = fileURLToPath(new URL("./fixtures/legal-baseline.json", import.meta.url));
const TERMS_V = ["2026-12-01", "2026-11-29"], PRIVACY_V = ["2026-12-02", "2026-12-01", "2026-11-29"];
export const PATHS = ["/terms", "/terms/dpa", "/privacy", ...TERMS_V.map((v) => `/terms?v=${v}`), ...PRIVACY_V.map((v) => `/privacy?v=${v}`)];
export const URLS = [...PATHS, ...PATHS.map((p) => "/en" + p)];

const BLOCK = new Set(["H1", "H2", "H3", "H4", "P", "LI", "TR", "DT", "DD", "SECTION", "DIV", "UL", "OL", "TABLE", "THEAD", "TBODY", "ARTICLE", "NAV"]);
const norm = (s) => s.replace(/\s+/g, " ").trim();

// 요소를 줄 목록으로 편다. 블록마다 줄을 바꾸고 칩은 표시를 붙여 인라인에 둔다
function lines(root) {
  const out = [];
  let cur = "";
  const flush = () => { const s = norm(cur); if (s) out.push(s); cur = ""; };
  const walk = (n) => {
    if (n.nodeType === 3) { cur += n.nodeValue; return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (tag === "SCRIPT" || tag === "STYLE") return;
    if (n.classList.contains("tbd")) { cur += `[[칩:${norm(n.textContent)}]]`; return; }
    if (tag === "BR") { flush(); return; }
    const blk = BLOCK.has(tag);
    if (blk) { flush(); cur += `<${tag.toLowerCase()}> `; }
    for (const c of n.childNodes) walk(c);
    if (tag === "TD" || tag === "TH") cur += " | ";
    if (blk) flush();
  };
  walk(root);
  flush();
  return out;
}

export function extract(html) {
  const doc = new JSDOM(html).window.document;
  const q = (s) => doc.querySelector(s);
  const links = (el) => el ? [...el.querySelectorAll("a")].map((a) => ({ href: a.getAttribute("href"), text: norm(a.textContent), current: a.getAttribute("aria-current") })) : [];
  const robots = q('meta[name="robots"]')?.getAttribute("content") ?? null;
  return {
    html_lang: doc.documentElement.getAttribute("lang"),
    title: doc.title, robots,
    notes: [...doc.querySelectorAll(".hd .note")].map((e) => norm(e.textContent)),
    eyebrow: norm(q(".hd .eb")?.textContent ?? ""),
    h1: norm(q(".hd h1")?.textContent ?? ""),
    meta: [...doc.querySelectorAll(".hd .meta > span")].filter((s) => !s.classList.contains("eds")).map((s) => lines(s).join(" ")),
    editions: links(q(".hd .meta .eds")),
    editionSelect: q(".hd .meta select") ? [...q(".hd .meta select").options].map((o) => `${o.value}=${norm(o.textContent)}`) : null,
    tabs: links(q(".hd .tabs")),
    summary: q("dl.sum") ? lines(q("dl.sum")) : null,
    toc: links(q(".toc")).map((l) => ({ href: l.href, text: l.text })),
    article: lines(q("article") ?? doc.body),
    chips: [...doc.querySelectorAll("article .tbd, .hd .tbd")].map((e) => norm(e.textContent)),
  };
}

async function grab(base, path) {
  const r = await fetch(base + path, { redirect: "manual" });
  const html = await r.text();
  return { status: r.status, location: r.headers.get("location"), ...(r.status === 200 ? extract(html) : { article: [] }) };
}

export async function snapAll(base) {
  const pages = {};
  for (const p of URLS) pages[p] = await grab(base, p);
  return { base, takenAt: new Date().toISOString(), pages };
}

// 두 값을 줄 단위로 펴서 다른 줄만 모은다
function flat(o, pre = "", acc = []) {
  if (Array.isArray(o)) { acc.push(`${pre}.length = ${o.length}`); o.forEach((v, i) => flat(v, `${pre}[${i}]`, acc)); }
  else if (o && typeof o === "object") for (const k of Object.keys(o)) flat(o[k], pre ? `${pre}.${k}` : k, acc);
  else acc.push(`${pre} = ${JSON.stringify(o)}`);
  return acc;
}
export function diff(a, b) {
  const A = new Map(flat(a).map((s) => [s.split(" = ")[0], s])), B = new Map(flat(b).map((s) => [s.split(" = ")[0], s]));
  const out = [];
  for (const k of new Set([...A.keys(), ...B.keys()])) if (A.get(k) !== B.get(k)) out.push(`  - ${A.get(k) ?? `${k} (없음)`}\n  + ${B.get(k) ?? `${k} (없음)`}`);
  return out;
}

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2], base = arg("--base", "https://quiry.me").replace(/\/$/, "");
  if (mode === "snap") {
    const file = arg("--out", DEFAULT_FILE), s = await snapAll(base);
    writeFileSync(file, JSON.stringify(s, null, 1) + "\n");
    for (const p of URLS) console.log(`${s.pages[p].status} ${p} 본문 ${s.pages[p].article.length}줄 칩 ${s.pages[p].chips?.length ?? 0}`);
    console.log(`기준본 ${file}`);
  } else if (mode === "check") {
    const base0 = JSON.parse(readFileSync(arg("--in", DEFAULT_FILE), "utf8")), now = await snapAll(base);
    let bad = 0;
    for (const p of URLS) {
      const d = diff(base0.pages[p], now.pages[p]);
      if (d.length) { bad++; console.log(`다름 ${p} (${d.length}곳)\n${d.slice(0, 40).join("\n")}`); } else console.log(`같음 ${p}`);
    }
    console.log(bad ? `실패: ${bad}/${URLS.length} 주소가 기준본과 다릅니다 (기준 ${base0.base} ${base0.takenAt}, 비교 ${base})` : `통과: ${URLS.length}개 주소가 기준본과 글자 단위로 같습니다`);
    process.exit(bad ? 1 : 0);
  } else { console.error("사용법: node scripts/legal-snapshot.mjs snap|check [--base URL] [--out|--in 파일]"); process.exit(2); }
}
