// 공개 약관 페이지가 term.quiry.me iframe 으로 낸 본문을, 임베드 전 기준본(fixtures/legal-baseline.json)과 글자 단위로 비교한다.
//   node scripts/legal-snapshot.mjs check [--base URL] [--in 파일]    16개 주소가 열리는지 보고 본문을 비교한다(안 열리면 종료코드 1)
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

// 임베드 방식(054eaa8c): 본문은 iframe(term.quiry.me ...?embed=inline)이 낸다. 그 주소를 따라가 본문 글자를 기준본 article 과 비교한다.
// 기준본은 임베드 전(DB 직접 렌더)에 떠 둔 것이라 snap 은 더 쓰지 않는다. 판 머리 문구와 태그 표시는 비교에서 뺀다.
const textOf = (line) => norm(line.replace(/^<[a-z0-9]+> /, "").replace(/\s*\|\s*/g, " ").replace(/^\d*\. ?/, "").replace(/^\d+(?=\D)/, "").replace(/\[\[칩:([^\]]*)\]\]/g, "$1"));
const baseLines = (a) => (a ?? []).filter((l) => !/^<[a-z0-9]+>$/.test(l.trim())).map(textOf).filter(Boolean);

async function grabEmbed(base, path) {
  const r = await fetch(base + path, { redirect: "manual" });
  if (r.status !== 200) return { status: r.status, lines: [] };
  const doc = new JSDOM(await r.text()).window.document;
  const src = doc.querySelector("iframe")?.getAttribute("src");
  if (!src) return { status: r.status, noIframe: true, lines: [] };
  const e = await fetch(src);
  const ed = new JSDOM(await e.text()).window.document;
  return { status: r.status, src, embedStatus: e.status, ver: norm(ed.querySelector(".ver")?.textContent ?? ""), lines: baseLines(lines(ed.querySelector(".doc") ?? ed.body)) };
}

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2], base = arg("--base", "https://quiry.me").replace(/\/$/, "");
  if (mode === "check") {
    const base0 = JSON.parse(readFileSync(arg("--in", DEFAULT_FILE), "utf8"));
    let bad = 0, open = 0;
    for (const p of URLS) {
      const g = await grabEmbed(base, p), want = baseLines(base0.pages[p].article);
      const ok = g.status === 200 && !g.noIframe && g.embedStatus === 200;
      if (ok) open++;
      const miss = want.filter((l) => !g.lines.includes(l)), extra = g.lines.filter((l) => !want.includes(l));
      const same = ok && !miss.length && !extra.length;
      if (!same) bad++;
      console.log(`${same ? "같음" : "다름"} ${p} ${ok ? "열림" : `안 열림(${g.status}${g.noIframe ? " iframe 없음" : ` embed ${g.embedStatus}`})`} ${g.ver ?? ""} 본문 ${g.lines.length}줄/기준 ${want.length}줄 ${same ? "" : `기준에만 ${miss.length}줄, 새 쪽에만 ${extra.length}줄`}`);
      for (const l of miss.slice(0, 3)) console.log(`  - ${l.slice(0, 80)}`);
      for (const l of extra.slice(0, 3)) console.log(`  + ${l.slice(0, 80)}`);
    }
    console.log(`열림 ${open}/${URLS.length}, 기준본과 같음 ${URLS.length - bad}/${URLS.length} (기준 ${base0.base} ${base0.takenAt}, 비교 ${base})`);
    process.exit(open === URLS.length ? 0 : 1);
  } else { console.error("사용법: node scripts/legal-snapshot.mjs check [--base URL] [--in 파일] (snap 은 임베드 전용 기준본이라 폐지)"); process.exit(2); }
}
