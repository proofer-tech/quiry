import "server-only";
import { createHash } from "node:crypto";
import { db, must } from "./db";
import type { ImportKind } from "./import-csv";
import type { Plan } from "./import";
import type { ImportFrom } from "./import-ask";

// 올린 파일과 계획의 보관, 이어서 하기, 파기(계약 docs/import.md 3절). attachments 버킷 <ws>/imports/ 아래:
//   <토큰>.src  올린 파일과 답(답을 바꿀 때 파일을 다시 올리지 않으려고 둔다)
//   <토큰>.json 계획(조각으로 나눠 반영한다)
// 반영을 마치거나 취소하면 바로, 아니면 24시간 뒤에 지운다.
export const PLAN_TTL_MS = 24 * 3600_000;
export const tokenOk = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);
export const fileHash = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

// by: 올린 사람(시작 전에는 이 사람만 연다). gate: 남은 질문이나 오류가 있거나 저장할 것이 없어 반영하지 않는다.
// enable_term: 약관과 동의를 켜겠다고 답했다(시작이 통과한 뒤에 켠다)
export type StoredPlan = Plan & { by?: string; expires_at?: string; sha256?: string; not_ready?: true; enable_term?: true };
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
export const savePlan = (ws: string, token: string, plan: StoredPlan) => put(`${dir(ws)}/${token}.json`, plan);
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

export type OpenImport = { token: string; import_id: string | null; next: number; total: number; file_name: string; at: string; by: string | null };
// 이어서 할 수 있는 것: 내가 올리고 아직 시작하지 않은 계획과, 멈춘 가져오기(호출자가 그 종류의 권한을 확인한다)
export async function openImports(a: { ws: string; account: string; kind: ImportKind; formId?: string | null; canTerm: boolean; canEnableTerm: boolean }): Promise<OpenImport[]> {
  const out: (OpenImport & { account: string | null })[] = [];
  let q = db().from("imports").select("id,file_name,account_id,plan_token,counts,created_at").eq("workspace_id", a.ws).eq("kind", a.kind).eq("status", "running")
    .gt("plan_expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(20);
  if (a.formId) q = q.eq("form_id", a.formId);
  for (const r of must(await q) as { id: string; file_name: string | null; account_id: string | null; plan_token: string; counts: { chunk?: number }; created_at: string }[]) {
    const plan = await loadPlan(a.ws, r.plan_token);
    // 동의가 든 계획은 term.write, 아직 첫 조각 전이고 서비스를 켜야 하는 계획은 켤 권한도 있어야 이어서 할 수 있다
    if (!plan || (hasConsents(plan) && !a.canTerm) || (plan.enable_term && r.counts.chunk === undefined && !a.canEnableTerm)) continue;
    const total = Math.max(plan.chunks.length, 1);
    out.push({ token: r.plan_token, import_id: r.id, next: Math.min((r.counts.chunk ?? -1) + 1, total - 1), total, file_name: r.file_name ?? "", at: r.created_at, by: null, account: r.account_id });
  }
  if (a.kind === "contacts") {
    // ponytail: .src 를 하나씩 받아 올린 사람을 본다. 하루치라 몇 개 안 된다. 늘어나면 토큰을 올린 사람을 DB 에 둔다
    const files = (await bucket().list(dir(a.ws), { limit: 100, sortBy: { column: "created_at", order: "desc" } })).data ?? [];
    for (const f of files.filter((x) => x.name.endsWith(".src"))) {
      const token = f.name.slice(0, -4);
      if (!tokenOk(token)) continue;
      const src = await loadSource(a.ws, token);
      if (!src || src.by !== a.account || (await importOf(a.ws, token))) continue;
      out.push({ token, import_id: null, next: 0, total: src.total, file_name: src.name, at: src.created_at, by: null, account: src.by });
    }
  }
  const ids = [...new Set(out.flatMap((x) => (x.account ? [x.account] : [])))];
  const names = new Map((ids.length ? (must(await db().from("accounts").select("id,name").in("id", ids)) as { id: string; name: string | null }[]) : []).map((x) => [x.id, x.name]));
  return out.map(({ account, ...x }) => ({ ...x, by: (account && names.get(account)) || null }));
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
