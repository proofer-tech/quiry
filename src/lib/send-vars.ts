// quiry 발송 치환자 해석기(순수, 의존성 없음). 본문과 제목의 {치환자} 를 받는 사람별로 채운다.
// 문법: {키} 또는 {키|기본값}. 키는 고객 정보(이름 name, 이메일 email, 전화 phone), 추가 필드(필드.키 field.키), 받는 사람 파일 열(열.머리글 col.머리글) 셋이다.
// 값이 비면 기본값을 쓰고, 값도 기본값도 없으면 그 받는 사람은 제외한다. 단 {이름} 과 {name} 은 기본값이 없어도 호출한 쪽의 대체 문구를 써서 옛 동작(fillName)과 같다.
// 알 수 없는 키는 글자 그대로 둔다. 코드에는 한글 리터럴을 쓰지 않으므로 한글 키는 유니코드 이스케이프로 적는다.

export type Vars = { name?: string | null; email?: string | null; phone?: string | null; fields?: Record<string, string | null | undefined>; cols?: Record<string, string | null | undefined> };

const TOKEN = /\{([^{}|\n]{1,80}?)(?:\|([^{}\n]{0,200}))?\}/g;
const NAME_KEYS = new Set(["이름", "name"]);
const EMAIL_KEYS = new Set(["이메일", "email"]);
const PHONE_KEYS = new Set(["전화", "phone"]);
const FIELD_PREFIX = ["필드.", "field."];
const COL_PREFIX = ["열.", "col."];

type Ref = { kind: "name" | "email" | "phone" | "field" | "col"; key: string };
// 토큰 키를 고객 정보-추가 필드-파일 열로 가른다. 모르는 키는 null
export function parseKey(raw: string): Ref | null {
  const k = raw.normalize("NFC").trim();
  if (NAME_KEYS.has(k.toLowerCase())) return { kind: "name", key: "name" };
  if (EMAIL_KEYS.has(k.toLowerCase())) return { kind: "email", key: "email" };
  if (PHONE_KEYS.has(k.toLowerCase())) return { kind: "phone", key: "phone" };
  for (const p of FIELD_PREFIX) if (k.toLowerCase().startsWith(p) && k.length > p.length) return { kind: "field", key: k.slice(p.length).trim() };
  for (const p of COL_PREFIX) if (k.toLowerCase().startsWith(p) && k.length > p.length) return { kind: "col", key: k.slice(p.length).trim() };
  return null;
}
const nfc = (m: Record<string, string | null | undefined> | undefined, key: string) => {
  if (!m) return "";
  const want = key.normalize("NFC").toLowerCase();
  for (const [k, v] of Object.entries(m)) if (k.normalize("NFC").trim().toLowerCase() === want) return (v ?? "").trim();
  return "";
};
export function valueOf(ref: Ref, v: Vars): string {
  if (ref.kind === "name") return (v.name ?? "").trim();
  if (ref.kind === "email") return (v.email ?? "").trim();
  if (ref.kind === "phone") return (v.phone ?? "").trim();
  return nfc(ref.kind === "field" ? v.fields : v.cols, ref.key);
}
const idOf = (r: Ref) => (r.kind === "field" || r.kind === "col" ? `${r.kind}.${r.key.normalize("NFC").toLowerCase()}` : r.kind);

export type Filled = { text: string; missing: string[] /* 값도 기본값도 없는 치환자 id */ };
// 한 글에서 치환한다. nameFallback 은 {이름} 이 비었을 때 넣는 말
export function fillVars(s: string, v: Vars, nameFallback: string): Filled {
  const missing: string[] = [];
  const text = s.replace(TOKEN, (all, key: string, def?: string) => {
    const ref = parseKey(key);
    if (!ref) return all;
    const val = valueOf(ref, v);
    if (val) return val;
    if (def !== undefined && def.trim()) return def.trim();
    if (ref.kind === "name") return nameFallback;
    missing.push(idOf(ref));
    return "";
  });
  return { text, missing };
}

export type Tally = {
  hasValue: Record<string, number>; // 치환자별 값 있는 사람 수(기본값으로 채운 사람은 세지 않는다)
  excluded: number[]; // 제외된 받는 사람의 위치(people 인덱스)
  excludedCount: number;
  sendable: number;
};
// 여러 글(제목, 본문 조각들)과 받는 사람 목록을 함께 보고 치환자별 값 있는 사람 수와 제외 인원을 센다
export function tally(texts: string[], people: Vars[], nameFallback: string): Tally {
  const ids = new Map<string, Ref>();
  for (const t of texts) for (const m of t.matchAll(TOKEN)) { const r = parseKey(m[1]); if (r) ids.set(idOf(r), r); }
  const hasValue: Record<string, number> = Object.fromEntries([...ids.keys()].map((k) => [k, 0]));
  const excluded: number[] = [];
  people.forEach((p, i) => {
    for (const [id, r] of ids) if (valueOf(r, p)) hasValue[id]++;
    if (texts.some((t) => fillVars(t, p, nameFallback).missing.length)) excluded.push(i);
  });
  return { hasValue, excluded, excludedCount: excluded.length, sendable: people.length - excluded.length };
}

// 받는 사람 한 명의 미리보기. resolveAudience 의 Picked(email, name)에 추가 필드와 파일 열을 얹어 쓴다
export type PickedLike = { email: string; name: string | null };
export const varsOfPicked = (p: PickedLike, extra?: Pick<Vars, "phone" | "fields" | "cols">): Vars => ({ name: p.name, email: p.email, ...extra });
export function previewFor(texts: string[], v: Vars, nameFallback: string): { texts: string[]; excluded: boolean; missing: string[] } {
  const out = texts.map((t) => fillVars(t, v, nameFallback));
  const missing = [...new Set(out.flatMap((o) => o.missing))];
  return { texts: out.map((o) => o.text), excluded: missing.length > 0, missing };
}

// 보내기 확정 때 값도 기본값도 없는 받는 사람을 뺀다. items 와 vars 는 같은 순서다
export function dropUnfilled<T>(items: T[], vars: Vars[], texts: string[], nameFallback: string): { keep: T[]; excluded: number } {
  const t = tally(texts, vars, nameFallback), bad = new Set(t.excluded);
  return { keep: items.filter((_, i) => !bad.has(i)), excluded: t.excludedCount };
}
// 글에 추가 필드 치환자가 있는가(없으면 필드 값을 읽지 않는다)
export const usesFields = (texts: string[]) => texts.some((t) => [...t.matchAll(TOKEN)].some((m) => parseKey(m[1])?.kind === "field"));
