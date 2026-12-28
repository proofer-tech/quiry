// 공개 약관 페이지(term.quiry.me/<워크스페이스>/<항목>)의 순수 함수(시험 대상). 결정 D30, D25.
// 공개 응답에는 배포 메모(deploy_note)를 절대 싣지 않는다: 읽는 열 목록(TEXT_COLS)에 넣지 않고, 화면용 타입에도 두지 않는다.
export const TEXT_COLS = "id,effective_on,seq,version,body,published_at";
export type PubText = { id: string; effective_on: string; seq: number; version: string; body: string; published_at: string };
export type Listed = PubText & { until: string | null }; // until: 다음 버전이 시행되기 전날(마지막이면 null)
export type TermView = { current: Listed | null; upcoming: Listed[]; past: Listed[]; shown: Listed | null };

// 한국 날짜(YYYY-MM-DD)
export const kstToday = (now: Date) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const dayBefore = (d: string) => new Date(Date.parse(d + "T00:00:00Z") - 86400_000).toISOString().slice(0, 10);
const key = (t: { effective_on: string; seq: number }) => `${t.effective_on}#${String(t.seq).padStart(6, "0")}`;

// 배포한 버전만 대상. 현재 = 시행일이 오늘 이전인 마지막 버전, 시행 예정 = 오늘 이후 버전(빠른 순), 이전 = 현재 앞의 버전(최신 순)
export function classify(texts: PubText[], today: string, ver?: string | null): TermView {
  const pub = texts.filter((t) => t.published_at).sort((a, b) => (key(a) < key(b) ? -1 : 1));
  const all: Listed[] = pub.map((t, i) => ({ ...t, until: pub[i + 1] ? dayBefore(pub[i + 1].effective_on) : null }));
  const inForce = all.filter((t) => t.effective_on <= today);
  const current = inForce.at(-1) ?? null;
  const upcoming = all.filter((t) => t.effective_on > today);
  const past = inForce.slice(0, -1).reverse();
  const pinned = ver ? all.find((t) => t.version === ver) ?? null : undefined;
  return { current, upcoming, past, shown: pinned === undefined ? current ?? upcoming[0] ?? null : pinned };
}

// 본문 줄 중 조 제목("제1조 (목적)", "부칙")과 마크다운 제목(#)을 목차로 쓴다
const HEAD = /^(제\s*\d+\s*조.*|부\s*칙.*|#{1,3}\s+.+)$/;
export type Block = { kind: "h" | "p"; text: string; id?: string };
export function blocks(body: string): Block[] {
  let n = 0;
  return body.replace(/\r\n?/g, "\n").split(/\n{2,}/).map((s) => s.trim()).filter(Boolean).flatMap((s): Block[] => {
    const lines = s.split("\n");
    if (!HEAD.test(lines[0].trim())) return [{ kind: "p", text: s }];
    const head = lines[0].trim().replace(/^#{1,3}\s+/, "");
    const out: Block[] = [{ kind: "h", text: head, id: `s${++n}` }];
    if (lines.length > 1) out.push({ kind: "p", text: lines.slice(1).join("\n").trim() });
    return out;
  });
}
export const toc = (b: Block[]) => b.filter((x) => x.kind === "h");

// 이전 버전과 비교: 블록 단위 LCS. same 은 그대로, add 는 새로 생김, del 은 사라짐
export type DiffRow = { op: "same" | "add" | "del"; text: string };
export function diffBlocks(a: Block[], b: Block[]): DiffRow[] {
  const x = a.map((s) => s.text), y = b.map((s) => s.text);
  const L: number[][] = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffRow[] = [];
  let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { out.push({ op: "same", text: y[j] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: "del", text: x[i++] });
    else out.push({ op: "add", text: y[j++] });
  }
  while (i < x.length) out.push({ op: "del", text: x[i++] });
  while (j < y.length) out.push({ op: "add", text: y[j++] });
  return out;
}

// 고지 메일에 싣는 조항 단위 비교: 새로 생긴 조항, 바뀐 조항, 없어진 조항의 제목. 조항 번호가 밀린 것은 변경이 아니다.
export type ClauseChanges = { added: string[]; changed: string[]; removed: string[] };
type Clause = { title: string; no: string; name: string; body: string; raw: string };
const ARTICLE = /^(?:#{1,3}\s+)?(?:\*\*)?(?:제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*\(.*)?|부\s*칙(?:\s*[(<:].*)?)$/;
const NUM = /^(제\s*\d+\s*[조장절](?:\s*의\s*\d+)?|(?:article|section)\s+\d+|\d+(?:\.\d+)*[.)])\s*/i;
const bare = (s: string) => s.replace(/제\s*\d+\s*[조장절](\s*의\s*\d+)?/g, "").replace(/\s+/g, " ").trim();
function clauses(body: string): Clause[] {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  // 조(제N조)가 있는 문서는 조와 장, 부칙만 경계로 본다(조 안의 작은 제목은 본문)
  const byArticle = lines.some((l) => /^(?:#{1,3}\s+)?(?:\*\*)?제\s*\d+\s*조/.test(l.trim()) && ARTICLE.test(l.trim()));
  const isHead = (l: string) => (byArticle ? ARTICLE.test(l) || /^#{1,3}\s+제\s*\d+\s*[장절]/.test(l) : /^#{1,3}\s+\S/.test(l) || ARTICLE.test(l));
  const out: { title: string; lines: string[] }[] = [];
  for (const l of lines) {
    if (isHead(l.trim())) out.push({ title: l.trim().replace(/^#{1,3}\s+/, "").replace(/\*\*/g, "").trim(), lines: [] });
    else out.at(-1)?.lines.push(l);
  }
  return out.map((c) => {
    const no = NUM.exec(c.title)?.[1].replace(/\s+/g, "") ?? "";
    return { title: c.title, no, name: bare(c.title.replace(NUM, "")), body: bare(c.lines.join("\n")), raw: c.lines.join("\n") };
  }).filter((c) => c.body || /조/.test(c.no)); // 본문 없는 장 제목과 문서 제목은 조항이 아니다
}
// 이름도 본문도 달라진 같은 번호의 조: 제목의 낱말 머리(한글 2자, 영문 4자)나 본문 낱말 3할이 겹치면 고쳐 쓴 조항이다
const heads = (s: string) => (s.toLowerCase().match(/[가-힣]{2,}|[a-z]{2,}/g) ?? []).filter((w) => !/^(and|of|the|to|or)$/.test(w)).map((w) => w.slice(0, /[a-z]/.test(w) ? 4 : 2));
function alike(o: Clause, c: Clause) {
  const t = new Set(heads(o.name));
  if (heads(c.name).some((w) => t.has(w))) return true;
  const x = new Set(o.body.split(" ")), y = new Set(c.body.split(" "));
  const n = [...x].filter((w) => y.has(w)).length;
  return n / (x.size + y.size - n) >= 0.3;
}
// 두 판의 조항 짝짓기. 조항으로 나눌 수 없으면 null
function pairs(prev: string, next: string) {
  const a = clauses(prev), b = clauses(next);
  if (!a.length || !b.length) return null;
  const pair = new Map<Clause, Clause>(), used = new Set<Clause>();
  // 앞선 기준부터 짝을 짓는다: 이름과 본문, 이름, 본문, 같은 번호의 고쳐 쓴 조
  for (const same of [
    (o: Clause, c: Clause) => o.name === c.name && o.body === c.body,
    (o: Clause, c: Clause) => !!c.name && o.name === c.name,
    (o: Clause, c: Clause) => !!c.body && o.body === c.body,
    (o: Clause, c: Clause) => !!c.no && o.no === c.no && alike(o, c),
  ]) for (const c of b) {
    if (pair.has(c)) continue;
    const o = a.find((o) => !used.has(o) && same(o, c));
    if (o) { pair.set(c, o); used.add(o); }
  }
  return { a, b, pair, used };
}
// 조항으로 나눌 수 없거나 바뀐 조항이 없으면 null
export function clauseChanges(prev: string, next: string): ClauseChanges | null {
  const p = pairs(prev, next);
  if (!p) return null;
  const { a, b, pair, used } = p;
  const r = {
    added: b.filter((c) => !pair.has(c)).map((c) => c.title),
    changed: b.filter((c) => { const o = pair.get(c); return o && (o.name !== c.name || o.body !== c.body); }).map((c) => c.title),
    removed: a.filter((o) => !used.has(o)).map((o) => o.title),
  };
  return r.added.length || r.changed.length || r.removed.length ? r : null;
}

// 고지 메일에 싣는 조항별 달라진 글(열쇠는 조항 제목). 문장 단위로 견주어 달라진 문장만 남긴다. 새 조항은 after, 없앤 조항은 before 만 있다.
// 부칙은 시행일과 회사 정보뿐이라 싣지 않는다
export type ClauseText = { before: string; after: string };
const sentences = (raw: string) => raw.split("\n").map((l) => l.trim().replace(/^#{1,3}\s+/, "").replace(/^(?:[-*]|\d+[.)]|[가-하][.)])\s+/, "").replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")).filter(Boolean).flatMap((l) => l.split(/(?<=[.!?])\s+(?=\S)/));
const joined = (x: string[]) => x.reduce((a, l) => (a ? `${a}${/[.!?,:]$/.test(a) ? "" : ","} ${l}` : l), ""); // 마침표 없는 목록 줄은 쉼표로 잇는다
export function clauseTexts(prev: string, next: string): Record<string, ClauseText> {
  const p = pairs(prev, next), out: Record<string, ClauseText> = {};
  if (!p) return out;
  const only = (x: string[], y: string[]) => { const s = new Set(y.map(bare)); return joined(x.filter((l) => !s.has(bare(l)))); };
  for (const c of p.b) {
    if (/^부\s*칙/.test(c.title)) continue;
    const o = p.pair.get(c), x = o ? sentences(o.raw) : [], y = sentences(c.raw);
    const d = { before: only(x, y), after: only(y, x) };
    if (d.before || d.after) out[c.title] = d;
  }
  for (const o of p.a) if (!p.used.has(o) && !out[o.title] && !/^부\s*칙/.test(o.title)) out[o.title] = { before: joined(sentences(o.raw)), after: "" };
  return out;
}
