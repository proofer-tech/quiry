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
