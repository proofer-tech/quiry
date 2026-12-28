import "server-only";
import { createHash } from "node:crypto";
import { db, must } from "./db";
import { toCsv, type ImportKind } from "./import-csv";
import { t } from "./i18n";
import type { Plan } from "./import";
import { batches } from "./import-match";
import type { ImportFrom, PlanView } from "./import-ask";
import type { SendRow } from "./import-send";

// 올린 파일과 계획의 보관, 이어서 하기, 파기(계약 docs/import.md 3절). attachments 버킷 <ws>/imports/ 아래:
//   <토큰>.src  올린 파일과 답(답을 바꿀 때 파일을 다시 올리지 않으려고 둔다)
//   <토큰>.json 계획(조각으로 나눠 반영한다)
//   <가져오기 id>.result.csv 줄마다 무엇이 되었는지
// 원본과 계획은 반영을 마치거나 취소하면 바로, 아니면 24시간 뒤에 지운다. 결과 파일은 24시간 뒤에 지운다.
export const PLAN_TTL_MS = 24 * 3600_000;
export const IMPORT_UNDO_MS = 24 * 3600_000; // 되돌리기와 결과 파일
export const tokenOk = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);
export const fileHash = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

// by: 올린 사람(시작 전에는 이 사람만 연다). gate: 남은 질문이나 오류가 있거나 저장할 것이 없어 반영하지 않는다.
// enable_term: 약관과 동의를 켜겠다고 답했다(시작이 통과한 뒤에 켠다)
// view: 시작할 때 화면이 보던 질문과 숫자. 시작한 뒤에는 다시 계산하면 수가 달라져서 이것을 그대로 보인다
export type StoredPlan = Plan & { by?: string; expires_at?: string; sha256?: string; not_ready?: true; enable_term?: true; view?: PlanView; planned_at?: string };
// 지난 발송의 계획. 질문도 조각도 없어 모양이 다르다. 올린 사람(by)만 반영하고 취소한다
export type StoredSend = { kind: "sends"; file_name: string; header: string[]; skips: Plan["skips"]; rows: SendRow[]; by: string; sha256: string; file_rows: number; expires_at: string };
export type Source = {
  text: string; name: string; from: ImportFrom; site: string | null; answers: unknown;
  by: string; sha256: string; created_at: string; expires_at: string; total: number;
};

const dir = (ws: string) => `${ws}/imports`;
const bucket = () => db().storage.from("attachments");
async function put(path: string, v: unknown) {
  const r = await bucket().upload(path, Buffer.from(JSON.stringify(v)), { contentType: "application/json", upsert: true });
  if (r.error) throw new Error(`import store: ${r.error.message}`);
}
// 없거나 만료된 것은 null. 만료된 것은 파기 크론을 기다리지 않고 지운다
async function get<T extends { expires_at?: string }>(ws: string, token: string, ext: "src" | "json"): Promise<T | null> {
  const r = await bucket().download(`${dir(ws)}/${token}.${ext}`);
  if (r.error || !r.data) return null;
  const v = JSON.parse(await r.data.text()) as T;
  if (v.expires_at && Date.parse(v.expires_at) <= Date.now()) { await dropPlan(ws, token); return null; }
  return v;
}

export const expiresAt = () => new Date(Date.now() + PLAN_TTL_MS).toISOString();
export const savePlan = (ws: string, token: string, plan: StoredPlan | StoredSend) => put(`${dir(ws)}/${token}.json`, plan);
export const loadPlan = (ws: string, token: string) => get<StoredPlan>(ws, token, "json");
export const saveSource = (ws: string, token: string, src: Source) => put(`${dir(ws)}/${token}.src`, src);
export const loadSource = (ws: string, token: string) => get<Source>(ws, token, "src");
export async function dropPlan(ws: string, token: string) {
  await bucket().remove([`${dir(ws)}/${token}.src`, `${dir(ws)}/${token}.json`]);
}

// 이 토큰으로 이미 시작한 가져오기(있으면 올린 사람이 아니어도 같은 권한이 있는 멤버가 이어서 한다)
export async function importOf(ws: string, token: string): Promise<{ id: string; kind: ImportKind } | null> {
  const rows = must(await db().from("imports").select("id,kind").eq("workspace_id", ws).eq("plan_token", token).order("created_at", { ascending: false }).limit(1)) as { id: string; kind: ImportKind }[];
  return rows[0] ?? null;
}

export const hasConsents = (plan: Plan) => plan.chunks.some((c) => c.some((o) => o.t === "setup" || ((o.t === "c_new" || o.t === "c_upd") && !!o.consents?.length)));

// 이 가져오기가 지금까지 저장한 고객 수
export async function savedCount(importId: string): Promise<number> {
  const r = await db().from("import_contacts").select("contact_id", { count: "exact", head: true }).eq("import_id", importId);
  if (r.error) throw new Error(r.error.message);
  return r.count ?? 0;
}

// from, site: 올린 화면(같은 화면에서만 다시 연다. 지금 화면의 preview 로 시작한 것은 null). mine: 내가 올린 것. contacts: 저장한 고객 수
export type OpenImport = { mine: boolean; contacts: number; token: string; import_id: string | null; next: number; total: number; file_name: string; at: string; by: string | null; from: ImportFrom | null; site: string | null };
type Perms = { canTerm: boolean; canEnableTerm: boolean };

// 멈춘 가져오기를 이 사람이 이어서 할 수 있으면 다음 조각과 조각 수, 아니면 null.
// 동의가 든 계획은 term.write, 아직 첫 조각 전이고 서비스를 켜야 하는 계획은 켤 권한도 있어야 한다
async function resumable(ws: string, r: { plan_token: string | null; plan_expires_at: string | null; counts: { chunk?: number } }, p: Perms) {
  if (!r.plan_token || !r.plan_expires_at || Date.parse(r.plan_expires_at) <= Date.now()) return null;
  const plan = await loadPlan(ws, r.plan_token);
  if (!plan || (hasConsents(plan) && !p.canTerm) || (plan.enable_term && r.counts.chunk === undefined && !p.canEnableTerm)) return null;
  const total = Math.max(plan.chunks.length, 1);
  return { token: r.plan_token, next: Math.min((r.counts.chunk ?? -1) + 1, total - 1), total };
}

// 이 사람이 올리고 아직 시작하지 않은 미리 보기
async function drafts(ws: string, account: string): Promise<{ token: string; src: Source }[]> {
  // ponytail: .src 를 하나씩 받아 올린 사람을 본다. 하루치라 몇 개 안 된다. 늘어나면 토큰을 올린 사람을 DB 에 둔다
  const files = (await bucket().list(dir(ws), { limit: 1000, sortBy: { column: "created_at", order: "desc" } })).data ?? [];
  const out: { token: string; src: Source }[] = [];
  for (const f of files.filter((x) => x.name.endsWith(".src"))) {
    const token = f.name.slice(0, -4);
    if (!tokenOk(token)) continue;
    const src = await loadSource(ws, token);
    if (src && src.by === account && !(await importOf(ws, token))) out.push({ token, src });
  }
  return out;
}

// 새 파일을 올리면 앞의 미리 보기는 버린다
export async function dropDrafts(ws: string, account: string, keep: string) {
  for (const d of await drafts(ws, account)) if (d.token !== keep) await dropPlan(ws, d.token);
}

async function accountNames(ids: (string | null)[]): Promise<(id: string | null) => string | null> {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  const rows = list.length ? (must(await db().from("accounts").select("id,name").in("id", list)) as { id: string; name: string | null }[]) : [];
  const names = new Map(rows.map((x) => [x.id, x.name]));
  return (id) => (id && names.get(id)) || null;
}

// 이어서 할 수 있는 것: 내가 올리고 아직 시작하지 않은 계획과, 멈춘 가져오기(호출자가 그 종류의 권한을 확인한다)
export async function openImports(a: { ws: string; account: string; kind: ImportKind; formId?: string | null } & Perms): Promise<OpenImport[]> {
  const out: (OpenImport & { account: string | null })[] = [];
  let q = db().from("imports").select("id,file_name,account_id,plan_token,plan_expires_at,counts,created_at").eq("workspace_id", a.ws).eq("kind", a.kind).eq("status", "running")
    .gt("plan_expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(20);
  if (a.formId) q = q.eq("form_id", a.formId);
  for (const r of must(await q) as { id: string; file_name: string | null; account_id: string | null; plan_token: string; plan_expires_at: string; counts: { chunk?: number }; created_at: string }[]) {
    const step = await resumable(a.ws, r, a);
    if (!step) continue;
    const [src, contacts] = await Promise.all([a.kind === "contacts" ? loadSource(a.ws, step.token) : null, savedCount(r.id)]);
    out.push({ ...step, import_id: r.id, file_name: r.file_name ?? "", at: r.created_at, by: null, from: src?.from ?? null, site: src?.site ?? null, mine: r.account_id === a.account, contacts, account: r.account_id });
  }
  if (a.kind === "contacts") {
    for (const { token, src } of await drafts(a.ws, a.account)) {
      out.push({ token, import_id: null, next: 0, total: src.total, file_name: src.name, at: src.created_at, by: null, from: src.from, site: src.site, mine: true, contacts: 0, account: src.by });
    }
  }
  const name = await accountNames(out.map((x) => x.account));
  return out.map(({ account, ...x }) => ({ ...x, by: name(account) }));
}

// 최근 고객 가져오기(설정 화면의 줄). 24시간 안의 것은 모두, 지난 것은 가장 최근 하나. 되돌린 것은 뺀다.
// contacts 는 저장한 고객 수다. token, next, total 은 이어서 할 수 있는 멈춘 가져오기에만 있다.
// undo_until 은 되돌릴 수 있을 때만 있다(지난 것, 동의가 들었는데 term.write 가 없는 사람은 null)
export type RecentImport = {
  import_id: string; status: "applied" | "running"; file_name: string; at: string; by: string | null; contacts: number;
  undo_until: string | null; token: string | null; next: number | null; total: number | null;
};
type ImportRow = {
  id: string; status: "applied" | "running"; file_name: string | null; account_id: string | null; plan_token: string | null; plan_expires_at: string | null;
  counts: { chunk?: number; contacts_new?: number; contacts_updated?: number; consents_saved?: number; withdrawals_saved?: number }; created_at: string; applied_at: string | null;
};
export async function recentImports(a: { ws: string } & Perms): Promise<RecentImport[]> {
  const since = new Date(Date.now() - IMPORT_UNDO_MS).toISOString();
  const base = () => db().from("imports").select("id,status,file_name,account_id,plan_token,plan_expires_at,counts,created_at,applied_at")
    .eq("workspace_id", a.ws).eq("kind", "contacts").neq("status", "undone").order("created_at", { ascending: false });
  // 기준 시각은 되돌리기와 같이 coalesce(applied_at, created_at) 이다
  const [fresh, past] = await Promise.all([
    base().or(`applied_at.gte.${since},and(applied_at.is.null,created_at.gte.${since})`).limit(100),
    base().or(`applied_at.lt.${since},and(applied_at.is.null,created_at.lt.${since})`).limit(1),
  ]);
  const rows = [...(must(fresh) as ImportRow[]), ...(must(past) as ImportRow[])];
  const name = await accountNames(rows.map((r) => r.account_id));
  return Promise.all(rows.map(async (r) => {
    const at = r.applied_at ?? r.created_at, until = Date.parse(at) + IMPORT_UNDO_MS;
    const saved = await savedCount(r.id);
    const step = r.status === "running" ? await resumable(a.ws, r, a) : null;
    const consents = (r.counts.consents_saved ?? 0) + (r.counts.withdrawals_saved ?? 0);
    return {
      import_id: r.id, status: r.status, file_name: r.file_name ?? "", at, by: name(r.account_id),
      // import_contacts 가 생기기 전의 가져오기는 그때 센 수를 쓴다
      contacts: saved || (r.counts.contacts_new ?? 0) + (r.counts.contacts_updated ?? 0),
      undo_until: until > Date.now() && (!consents || a.canTerm) ? new Date(until).toISOString() : null,
      token: step?.token ?? null, next: step?.next ?? null, total: step?.total ?? null,
    };
  }));
}

const resultPath = (ws: string, importId: string) => `${dir(ws)}/${importId}.result.csv`;
export async function loadResult(ws: string, importId: string): Promise<string | null> {
  const r = await bucket().download(resultPath(ws, importId));
  // text() 는 BOM 을 벗긴다. 받은 바이트 그대로 돌려줘야 엑셀이 한글을 읽는다
  return r.error || !r.data ? null : new TextDecoder("utf-8", { ignoreBOM: true }).decode(await r.data.arrayBuffer());
}

// 1,000줄 너머까지 읽는다
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const r = must(await page(from, from + 999)) as T[];
    out.push(...r);
    if (r.length < 1000) return out;
  }
}

// 결과 파일을 만들어 둔다. 고객과 동의는 계획이 아니라 DB 에 실제로 남은 것(import_contacts, consent_events)을 적는다.
// 그래야 나눠 반영하거나 이어서 끝낸 가져오기, 그 사이 고객이 합쳐진 가져오기도 맞는다
export async function writeResult(ws: string, importId: string, plan: Plan): Promise<void> {
  const L = plan.locale ?? "ko", lines = plan.lines ?? [];
  const [linked, events, created, imp] = await Promise.all([
    all<{ contact_id: string; outcome: string }>((a, b) => db().from("import_contacts").select("contact_id,outcome").eq("import_id", importId).order("contact_id").range(a, b)),
    all<{ contact_id: string; item_id: string; kind: string; occurred_at: string; history_only: boolean }>((a, b) =>
      db().from("consent_events").select("contact_id,item_id,kind,occurred_at,history_only").eq("workspace_id", ws).eq("import_id", importId).order("id").range(a, b)),
    all<{ id: string; external_id: string | null }>((a, b) => db().from("contacts").select("id,external_id").eq("workspace_id", ws).eq("import_id", importId).order("id").range(a, b)),
    db().from("imports").select("setup").eq("id", importId).eq("workspace_id", ws).single(),
  ]);
  const setup = (must(imp) as { setup: { items?: Record<string, string> } | null }).setup;

  // 새 고객 ref 를 만든 고객 id 로 잇는다: 작업의 회원 번호, 이메일, 휴대폰이 곧 그 고객의 것이다
  const ids = new Map<string, string>(); // "x:", "e:", "p:" + 값 -> 고객 id
  const contactKey = new Map<string, string>(); // 고객 id -> 이메일(없으면 휴대폰)
  for (const c of created) if (c.external_id) ids.set(`x:${c.external_id}`, c.id);
  const need = [...new Set([...created.map((c) => c.id), ...lines.flatMap((l) => (l.who && !l.key ? [l.who] : []))])].filter((v) => v.length === 36);
  for (const b of batches(need, 100)) {
    const r = must(await db().from("contact_identities").select("contact_id,kind,value").eq("workspace_id", ws).in("contact_id", b)) as { contact_id: string; kind: string; value: string }[];
    for (const x of r) {
      ids.set(`${x.kind === "email" ? "e" : "p"}:${x.value}`, x.contact_id);
      if (x.kind === "email" || !contactKey.has(x.contact_id)) contactKey.set(x.contact_id, x.value);
    }
  }
  const refs = new Map<string, string>();
  for (const o of plan.chunks.flat()) {
    if (o.t !== "c_new") continue;
    const id = [o.external_id && `x:${o.external_id}`, ...o.emails.map((e) => `e:${e}`), ...o.phones.map((p) => `p:${p}`)].flatMap((k) => (k ? ids.get(k) ?? [] : []))[0];
    if (id) refs.set(o.ref, id);
  }

  const outcome = new Map(linked.map((x) => [x.contact_id, x.outcome]));
  const items = [...new Set(events.map((e) => e.item_id))];
  const names = new Map((items.length ? (must(await db().from("consent_items").select("id,name").in("id", items)) as { id: string; name: string }[]) : []).map((x) => [x.id, x.name]));
  const keyOf = (contact: string, item: string, kind: string, at: string) => `${contact}|${item}|${kind}|${Date.parse(at)}`;
  const saved = new Map(events.map((e) => [keyOf(e.contact_id, e.item_id, e.kind, e.occurred_at), e]));
  const used = new Set<string>(), first = new Map<string, number>(); // 동의 한 건과 고객 한 명은 처음 줄에만 센다

  const rows = lines.map((l) => {
    const why = [...l.why], got: string[] = [];
    let result = "skipped", key = l.key;
    if (l.who) {
      const id = l.who.length === 36 ? l.who : refs.get(l.who);
      const o = id ? outcome.get(id) : undefined;
      if (!id || !o) why.unshift(t(L, "import.result.gone"));
      else {
        result = o === "new" || o === "undraft" ? "new" : "existing";
        key ||= contactKey.get(id) ?? "";
        const before = first.get(id);
        if (before === undefined) first.set(id, l.row); else why.push(t(L, "import.result.sameAs", { n: before }));
        let history = false, existing = false;
        for (const [ref, kind, at] of l.c) {
          const k = keyOf(id, setup?.items?.[ref] ?? ref, kind, at), e = saved.get(k);
          if (!e) { existing = true; continue; }
          if (used.has(k)) continue;
          used.add(k);
          const name = names.get(e.item_id) ?? "";
          got.push(kind === "withdrawn" ? t(L, "import.result.withdrawn", { item: name }) : name);
          history ||= e.history_only;
        }
        if (history) why.push(t(L, "import.result.historyOnly"));
        if (existing) why.push(t(L, "import.result.existingConsent"));
      }
    }
    return [l.row, t(L, `import.result.${result}`), why.join(" / "), got.join(" / "), key];
  });
  const head = [t(L, "import.result.row"), t(L, "import.result.outcome"), t(L, "import.skipReasonCol"), t(L, "import.result.consents"), t(L, "import.result.key")];
  const r = await bucket().upload(resultPath(ws, importId), Buffer.from(toCsv([head, ...rows])), { contentType: "text/csv; charset=utf-8", upsert: true });
  if (r.error) throw new Error(`import store: ${r.error.message}`);
}

// 끝내지 않은 올린 파일, 계획, 결과 파일을 하루 뒤 지운다(파기 크론과 매시 크론). 지운 수를 돌려준다
export async function purgeStalePlans(): Promise<number> {
  let n = 0;
  const top = await db().storage.from("attachments").list("", { limit: 1000 });
  for (const d of (top.data ?? []).filter((x) => !x.id)) {
    const l = await bucket().list(dir(d.name), { limit: 1000 });
    const old = (l.data ?? []).filter((f) => f.id && Date.now() - Date.parse(f.created_at ?? "") > PLAN_TTL_MS).map((f) => `${dir(d.name)}/${f.name}`);
    if (old.length) { await bucket().remove(old); n += old.length; }
  }
  return n;
}
