import "server-only";
import { db, must } from "./db";
import { t, type Locale } from "./i18n";
import { colLabel } from "./import-csv";
import { fieldValuesOf, tagsOf } from "./lead";
import type { Extras, Full, Op } from "./import";

// 가져오기의 고객 맞추기: 파일의 줄을 기존 고객(과 앞줄이 만든 새 고객)에 잇고, 섞으면 안 되는 줄을 가르고, 빈칸만 채운다.
// 색인과 합치기는 대화, 응답 가져오기도 쓰지만 그쪽은 find(이메일, 휴대폰, 회원 번호 순)를 그대로 쓰고, 고객 가져오기만 match 를 쓴다.

export const LEN = { name: 100, memo: 4000, external_id: 200, body: 8000 };
export const batches = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
export const lc = (x: string) => x.trim().toLowerCase();

export type Who = { emails: string[]; phones: string[]; ext: string | null };
export type Bad = { bad: string };
export const isBad = (x: unknown): x is Bad => !!x && typeof x === "object" && "bad" in x;
export type Rec = { id: string; name: string | null; memo: string | null; external_id: string | null; email: Set<string>; phone: Set<string>; op?: Extract<Op, { t: "c_new" }>; upd?: Extract<Op, { t: "c_upd" }> };

const nameKey = (s: string) => s.normalize("NFC").replace(/\s+/g, "").toLowerCase();

export class Index {
  by = new Map<string, Rec>();
  recs = new Map<string, Rec>();
  add(r: Rec) {
    this.recs.set(r.id, r);
    for (const e of r.email) this.by.set(`e:${e}`, r);
    for (const p of r.phone) this.by.set(`p:${p}`, r);
    if (r.external_id) this.by.set(`x:${r.external_id}`, r);
  }
  // 대화, 응답 가져오기: 이메일, 휴대폰, 회원 번호 순
  find(i: Who): Rec | null {
    for (const e of i.emails) { const r = this.by.get(`e:${e}`); if (r) return r; }
    for (const p of i.phones) { const r = this.by.get(`p:${p}`); if (r) return r; }
    return i.ext ? this.by.get(`x:${i.ext}`) ?? null : null;
  }
  // 고객 가져오기: 회원 번호, 이메일, 휴대폰 순. 다른 사람일 수 있는 세 경우는 이유를 돌려준다
  match(w: Who, name: string | null, L: Locale): Rec | null | Bad {
    const byExt = w.ext ? this.by.get(`x:${w.ext}`) : undefined;
    const byEmail = w.emails.flatMap((e) => this.by.get(`e:${e}`) ?? []);
    if (byExt) return byEmail.some((r) => r !== byExt) ? { bad: t(L, "import.skip.externalConflict", { value: w.ext! }) } : byExt;
    const r = byEmail[0];
    if (r) return w.ext && r.external_id && r.external_id !== w.ext ? { bad: t(L, "import.skip.externalDiffers", { value: w.ext }) } : r;
    for (const p of w.phones) {
      const x = this.by.get(`p:${p}`);
      if (x) return name && x.name && nameKey(name) !== nameKey(x.name) ? { bad: t(L, "import.skip.phoneName", { value: p }) } : x;
    }
    return null;
  }
}

// 지운 고객(deleted_at)은 색인에 올리지 않는다
export async function loadIndex(ws: string, keys: { emails: string[]; phones: string[]; ext: string[] }): Promise<Index> {
  const ids = new Set<string>();
  for (const [kind, vals] of [["email", keys.emails], ["phone", keys.phones]] as const) {
    for (const b of batches([...new Set(vals)], 150)) {
      const r = must(await db().from("contact_identities").select("contact_id").eq("workspace_id", ws).eq("kind", kind).in("value", b)) as { contact_id: string }[];
      r.forEach((x) => ids.add(x.contact_id));
    }
  }
  for (const b of batches([...new Set(keys.ext)], 150)) {
    const r = must(await db().from("contacts").select("id").eq("workspace_id", ws).is("merged_into", null).is("deleted_at", null).in("external_id", b)) as { id: string }[];
    r.forEach((x) => ids.add(x.id));
  }
  const idx = new Index();
  for (const b of batches([...ids], 150)) {
    const cs = must(await db().from("contacts").select("id,name,memo,external_id").eq("workspace_id", ws).is("merged_into", null).is("deleted_at", null).in("id", b)) as Omit<Rec, "email" | "phone">[];
    const is = must(await db().from("contact_identities").select("contact_id,kind,value").in("contact_id", cs.map((c) => c.id))) as { contact_id: string; kind: string; value: string }[];
    for (const c of cs) {
      const mine = is.filter((x) => x.contact_id === c.id);
      idx.add({ ...c, email: new Set(mine.filter((x) => x.kind === "email").map((x) => x.value)), phone: new Set(mine.filter((x) => x.kind === "phone").map((x) => x.value)) });
    }
  }
  return idx;
}

// 새 고객 작업을 만들고 색인에 가상 고객으로 올린다(같은 파일의 뒤 줄이 같은 고객이면 이 작업에 합친다)
let refSeq = 0;
export function createContact(idx: Index, w: Who, name: string | null, memo: string | null): Rec {
  const ref = `n${++refSeq}`;
  const op: Extract<Op, { t: "c_new" }> = { t: "c_new", ref, name, memo, external_id: w.ext, emails: [...w.emails], phones: [...w.phones] };
  const r: Rec = { id: ref, name, memo, external_id: w.ext, email: new Set(w.emails), phone: new Set(w.phones), op };
  idx.add(r);
  return r;
}

const updOf = (r: Rec) => (r.upd ??= { t: "c_upd", id: r.id, emails: [], phones: [] });

// 메모에 덧붙일 글. 이미 있는 내용은 뺀다. 사람이 다른 줄을 고쳤어도 남아 있는 줄은 다시 붙지 않는다
function memoAdd(cur: string, add: string): string {
  if (cur.includes(add)) return "";
  const have = new Set(cur.split("\n").map((x) => x.trim()));
  const lines = add.split("\n").filter((x) => x.trim());
  const rest = lines.filter((x) => !have.has(x.trim()));
  return rest.length === lines.length ? add : rest.join("\n");
}

// 이미 있는 고객(가상 포함)에 줄의 값을 합친다. 이름과 회원 번호는 빈칸만 채우고, 이메일과 휴대폰은 임자 없는 것만 더하고, 메모는 덧붙인다
export function mergeInto(idx: Index, r: Rec, w: Who, name: string | null, memo: string | null, L: Locale): true | false | Bad {
  const patch: { name?: string; external_id?: string; emails: string[]; phones: string[] } = { emails: [], phones: [] };
  if (name && !r.name) patch.name = name;
  if (w.ext && !r.external_id && !idx.by.has(`x:${w.ext}`)) patch.external_id = w.ext;
  for (const e of w.emails) if (!r.email.has(e) && !idx.by.has(`e:${e}`)) patch.emails.push(e);
  for (const p of w.phones) if (!r.phone.has(p) && !idx.by.has(`p:${p}`)) patch.phones.push(p);
  const added = memo ? memoAdd(r.memo ?? "", memo) : "";
  const next = added && (r.memo ? `${r.memo}\n${added}` : added);
  if (next.length > LEN.memo) return { bad: t(L, "import.skip.tooLong", { field: colLabel("contacts", "memo", L) }) };
  if (!patch.name && !next && !patch.external_id && !patch.emails.length && !patch.phones.length) return false;
  if (patch.name) r.name = patch.name;
  if (next) r.memo = next;
  if (patch.external_id) { r.external_id = patch.external_id; idx.by.set(`x:${patch.external_id}`, r); }
  for (const e of patch.emails) { r.email.add(e); idx.by.set(`e:${e}`, r); }
  for (const p of patch.phones) { r.phone.add(p); idx.by.set(`p:${p}`, r); }
  const o = r.op ?? updOf(r); // 이 파일이 만드는 새 고객이면 새 고객 작업에 합친다
  if (patch.name) o.name = patch.name;
  if (next) {
    o.memo = next; // 완성된 글도 함께 보낸다(memo_add 를 모르는 DB 함수가 쓴다)
    if (o.t === "c_upd") o.memo_add = o.memo_add ? `${o.memo_add}\n${added}` : added;
  }
  if (patch.external_id) o.external_id = patch.external_id;
  o.emails.push(...patch.emails); o.phones.push(...patch.phones);
  return true;
}

export type Existing = { tags: Set<string>; values: Record<string, string>; sites: Set<string>; mailOff: boolean };
export async function existingOf(ws: string, ids: string[]): Promise<Map<string, Existing>> {
  const [tg, fv] = await Promise.all([tagsOf(ws, ids), fieldValuesOf(ws, ids)]);
  const out = new Map<string, Existing>(ids.map((id) => [id, { tags: new Set((tg.get(id) ?? []).map((x) => lc(x.name))), values: fv.get(id) ?? {}, sites: new Set<string>(), mailOff: false }]));
  for (const b of batches(ids, 150)) {
    const r = must(await db().from("contact_sites").select("contact_id,widget_id").eq("workspace_id", ws).in("contact_id", b)) as { contact_id: string; widget_id: string }[];
    for (const x of r) out.get(x.contact_id)?.sites.add(x.widget_id);
    const off = must(await db().from("contacts").select("id").eq("workspace_id", ws).in("id", b).not("send_mail_off_at", "is", null)) as { id: string }[];
    for (const x of off) out.get(x.id)!.mailOff = true;
  }
  return out;
}

// 줄의 태그, 필드 값, 사이트를 고객 작업에 합친다. 태그와 사이트는 없는 것만 더하고 필드 값은 빈칸만 채운다. 바뀐 것이 있으면 true
export function addExtras(r: Rec, x: Full, ex: Existing | undefined): boolean {
  const o: Extras = r.op ?? r.upd ?? {};
  const cur: Full = { tags: o.tags ?? [], fields: o.fields ?? {}, sites: o.sites ?? [], consents: o.consents ?? [], mail_off: o.mail_off };
  const tags = x.tags.filter((n) => !ex?.tags.has(lc(n)) && !cur.tags.some((y) => lc(y) === lc(n)));
  const fields = Object.entries(x.fields).filter(([k]) => !ex?.values[k] && !cur.fields[k]);
  const sites = x.sites.filter((w) => !ex?.sites.has(w) && !cur.sites.includes(w));
  // 동의는 이력에 추가만 하므로 같은 항목, 시각, 상태가 이미 작업에 있는 것만 뺀다
  const consents = x.consents.filter((c) => !cur.consents.some((y) => y.item_id === c.item_id && y.item_ref === c.item_ref && y.at === c.at && y.kind === c.kind));
  const mail = x.mail_off && !ex?.mailOff && !cur.mail_off ? x.mail_off : undefined; // 이미 끈 고객과 이 파일에서 이미 끈 줄은 건너뛴다
  if (!tags.length && !fields.length && !sites.length && !consents.length && !mail) return false;
  const tgt: Extras = r.op ?? updOf(r);
  tgt.tags = [...cur.tags, ...tags]; tgt.fields = { ...cur.fields, ...Object.fromEntries(fields) }; tgt.sites = [...cur.sites, ...sites]; if (consents.length) tgt.consents = [...cur.consents, ...consents]; if (mail) tgt.mail_off = mail;
  return true;
}
