// 작성 화면의 치환자 입력이 쓰는 순수 함수(화면 없음, 시험 가능): 메뉴 항목, 토큰 만들기, 본문 글 펴기, 값이 빈 받는 사람 세기
import { parseKey, valueOf, type Vars } from "./send-vars";
import type { Block } from "./send-blocks";

export type Person = { email: string; name: string | null; fields: Record<string, string> };
export type VarOpt = { g: "contact" | "field" | "col"; key: string; label: string; sample: string; have: number; total: number };
export const toVars = (p: Person): Vars => ({ name: p.name, email: p.email, fields: p.fields, cols: {} });
const SAFE = /[{}|\n]/;

// 메뉴에 올릴 치환자: 고객 정보(이름, 이메일), 추가 필드. 값 있는 사람 수는 불러온 받는 사람 기준이다
export function varOpts(people: Person[], fieldNames: string[], T: Record<string, string>): VarOpt[] {
  const mk = (g: VarOpt["g"], key: string, label: string): VarOpt => {
    const ref = parseKey(key)!, have = people.filter((p) => valueOf(ref, toVars(p))).length;
    return { g, key, label, sample: people.map((p) => valueOf(ref, toVars(p))).find(Boolean) ?? "", have, total: people.length };
  };
  // 본문에 넣는 키는 화면 언어를 따른다(사전의 tk*). 해석기는 두 언어를 모두 받는다
  return [mk("contact", T.tkName, T.vName), mk("contact", T.tkEmail, T.vEmail),
    ...fieldNames.filter((n) => n.trim() && !SAFE.test(n)).map((n) => mk("field", `${T.tkField}.${n}`, n))];
}
export const tokenOf = (o: VarOpt, def: string) => { const d = def.replace(/[{}|\n]/g, "").trim(); return `{${o.key}${d ? `|${d}` : ""}}`; };

export const filterOpts = (opts: VarOpt[], q: string) => opts.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()) || o.key.toLowerCase().includes(q.toLowerCase()));

// 글 조각들을 치환자 해석기에 넘길 글로 편다(이름 칩은 글자 {name} 으로 본다. 해석 결과는 {이름} 과 같다)
export function blockTexts(blocks: Block[]): string[] {
  const out: string[] = [];
  const runs = (rs: { text: string; v?: true }[]) => rs.map((r) => (r.v ? "{name}" : r.text)).join("");
  for (const b of blocks) {
    if ("runs" in b) out.push(runs(b.runs));
    else if ("items" in b) for (const it of b.items) out.push(runs(it));
    else if (b.type === "btn") out.push(b.label, b.url);
  }
  return out.filter(Boolean);
}

// 본문에 쓴 치환자별로 값이 비는 사람 수와 기본값을 센다(기본값이 있으면 경고, 없으면 제외)
export type Gap = { id: string; label: string; def: string; n: number };
export function gaps(texts: string[], people: Person[], T: Record<string, string>): { warn: Gap[]; drop: Gap[]; excluded: number } {
  const seen = new Map<string, { key: string; label: string; def: string }>();
  for (const t of texts) for (const m of t.matchAll(/\{([^{}|\n]{1,80}?)(?:\|([^{}\n]{0,200}))?\}/g)) {
    const r = parseKey(m[1]); if (!r || r.kind === "name") continue;
    const id = `${r.kind}.${r.key.toLowerCase()}`, prev = seen.get(id), def = (m[2] ?? "").trim();
    seen.set(id, { key: m[1].trim(), label: r.kind === "field" ? r.key : r.kind === "email" ? T.vEmail : r.kind === "phone" ? T.vPhone : r.key, def: prev?.def || def });
  }
  const warn: Gap[] = [], drop: Gap[] = [], bad = new Set<number>();
  for (const [id, s] of seen) {
    const r = parseKey(s.key)!, empty = people.flatMap((p, i) => (valueOf(r, toVars(p)) ? [] : [i]));
    if (!empty.length) continue;
    if (s.def) warn.push({ id, label: s.label, def: s.def, n: empty.length });
    else { drop.push({ id, label: s.label, def: "", n: empty.length }); empty.forEach((i) => bad.add(i)); }
  }
  return { warn, drop, excluded: bad.size };
}

