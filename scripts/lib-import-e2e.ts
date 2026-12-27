// 가져오기 E2E 시험(test-import-console.ts, test-import-acceptance.ts)이 함께 쓰는 도우미: 실제 앱 서버와 로컬 QA DB 에 자기 계정과 워크스페이스를 만들고 끝에 지운다.
// 부르는 쪽이 CONSOLE_URL 과 SUPABASE_URL 이 로컬인지 먼저 확인한다.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const APP = process.env.CONSOLE_URL!, SB = process.env.SUPABASE_URL!;
const { db, must } = await import("../src/lib/db");
export { db, must };
const { parseCsv } = await import("../src/lib/import-csv");
export const ins = async (t: string, row: Record<string, unknown> | Record<string, unknown>[]) => must(await db().from(t).insert(row).select("*")) as any[];
export let fail = 0;
export const check = (name: string, f: () => Promise<void>) => f().then(() => console.log("PASS", name), (e) => { fail++; console.log("FAIL", name, e instanceof Error ? e.message : e); });

export const tag = `imc-${Date.now().toString(36)}`;
export const users: string[] = [], spaces: string[] = [];
export async function mkUser(name: string) {
  const email = `${tag}-${name}@example.com`, password = `pw-${crypto.randomUUID()}`;
  const u = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (u.error) throw u.error;
  users.push(u.data.user.id);
  must(await db().from("accounts").upsert({ id: u.data.user.id, email, name }).select("id"));
  const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY!, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  const session = await r.json();
  assert.ok(session.access_token, JSON.stringify(session));
  return { id: u.data.user.id, email, password, cookie: `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}` };
}
export type User = Awaited<ReturnType<typeof mkUser>>;
export async function mkSpace(name: string, owner: User, plan = "partner") {
  const slug = `${tag}-${name}`;
  const [w] = await ins("workspaces", { slug, name: slug, owner_account_id: owner.id, plan });
  spaces.push(w.id);
  await ins("memberships", { workspace_id: w.id, account_id: owner.id, status: "active" });
  const [site] = await ins("widgets", { workspace_id: w.id, key: `k-${slug}`, name: "site", page_slug: slug });
  return { id: w.id as string, slug, site: site.id as string };
}
export type Space = Awaited<ReturnType<typeof mkSpace>>;
export async function join(w: Space, u: User, keys: string[]) {
  await ins("memberships", { workspace_id: w.id, account_id: u.id, status: "active" });
  const [g] = await ins("permission_groups", { workspace_id: w.id, name: `g-${u.id.slice(0, 8)}` });
  await ins("permission_group_items", keys.map((permission_key) => ({ group_id: g.id, permission_key })));
  await ins("membership_groups", { workspace_id: w.id, account_id: u.id, group_id: g.id });
}

export async function call(u: User, w: Space, query: string, body?: unknown) {
  const raw = typeof body === "string";
  const r = await fetch(`${APP}/api/console/${w.slug}/import?${query}`, {
    method: body === undefined ? "GET" : "POST", redirect: "manual",
    headers: { cookie: u.cookie, ...(body === undefined || raw ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const text = await r.text();
  let j: any = null;
  try { j = JSON.parse(text); } catch { j = text; }
  return { status: r.status, j };
}
export const plan = async (u: User, w: Space, csv: string, q = "") => {
  const r = await call(u, w, `action=plan&kind=contacts&name=t.csv${q}`, csv);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  return r.j;
};
export const answer = async (u: User, w: Space, token: string, answers: unknown) => {
  const r = await call(u, w, "action=answer", { token, answers });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  return r.j;
};
export const apply = (u: User, w: Space, token: string, n = 0, import_id: string | null = null) => call(u, w, "action=apply", { token, n, import_id });

export const csv = (head: string[], rows: string[][]) => [head, ...rows].map((r) => r.join(",")).join("\r\n") + "\r\n";
export const many = (p: string, n: number) => csv(["이름", "이메일", "가입일", "광고 수신"], Array.from({ length: n }, (_, i) => [`${p}${i}`, `${p}${i}@example.com`, "2026-03-01", "Y"]));
export const count = async (t: string, ws: string) => (await db().from(t).select("*", { count: "exact", head: true }).eq("workspace_id", ws)).count ?? 0;
export const files = async (ws: string) => ((await db().storage.from("attachments").list(`${ws}/imports`)).data ?? []).map((f) => f.name).sort();
// 결과 CSV: {status, bom, rows: [줄 번호, 결과, 이유, 저장한 동의, 이메일 또는 휴대폰]}
export async function result(u: User, w: Space, id: string) {
  const r = await fetch(`${APP}/api/console/${w.slug}/import?result=${id}`, { headers: { cookie: u.cookie }, redirect: "manual" });
  const bytes = new Uint8Array(await r.arrayBuffer());
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const rows = r.status === 200 ? parseCsv(new TextDecoder().decode(bytes)).filter((x) => x.length > 1) : [];
  return { status: r.status, bom, head: rows[0], rows: rows.slice(1) };
}
export const tally = (rows: string[][]) => {
  const one = (v: string) => rows.filter((x) => x[1] === v && !x[2].includes("번 줄과 같은 고객")).length;
  return { new: one("새 고객"), existing: one("이미 있는 고객"), skipped: rows.filter((x) => x[1] === "건너뜀").length, consents: rows.flatMap((x) => (x[3] ? x[3].split(" / ") : [])).filter((x) => !x.endsWith("(거부)")).length };
};
export const imp = async (id: string) => must(await db().from("imports").select("*").eq("id", id).single()) as any;
export const termOn = async (ws: string) => !!(must(await db().from("workspaces").select("settings").eq("id", ws).single()) as any).settings?.services?.term;

// 로컬 QA DB 는 스키마만 떠 와서 권한 목록 일부가 비어 있다. MCP 토큰은 목록에 있는 키만 갖는다. 넣은 것만 끝에 지운다
const catalog = must(await db().from("permissions").upsert(
  [{ key: "workspace.settings", area: "workspace", description: "test", scope: "workspace" }, { key: "form.manage", area: "form", description: "test", scope: "site" }, { key: "conversation.read.all", area: "conversation", description: "test", scope: "site" }],
  { onConflict: "key", ignoreDuplicates: true },
).select("key")) as { key: string }[];

export const mcpToken = async (w: Space, u: User, keys: string[]) => {
  const token = `qry_${crypto.randomUUID()}`;
  await ins("api_tokens", { workspace_id: w.id, name: "t", token_hash: createHash("sha256").update(token).digest("hex"), permission_keys: keys, created_by: u.id });
  return token;
};
export const mcp = async (token: string, name: string, args: Record<string, unknown>) => {
  const r = await fetch(`${APP}/api/mcp`, {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const text = await r.text();
  const msg = JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
  const res = msg.result;
  assert.ok(res, text);
  let body: any = res.content[0].text;
  try { body = JSON.parse(body); } catch { /* 사람용 문구 */ }
  return { error: !!res.isError, body };
};
export async function cleanup() {
  for (const id of spaces) {
    for (;;) { // 고객이 많으면 한 번에 지울 때 statement timeout 에 걸려 나눠 지운다
      const rows = must(await db().from("contacts").select("id").eq("workspace_id", id).limit(100)) as { id: string }[];
      if (!rows.length) break;
      const r = await db().from("contacts").delete().in("id", rows.map((x) => x.id));
      if (r.error) { console.log("cleanup", r.error.message); break; }
    }
    const names = await files(id);
    if (names.length) await db().storage.from("attachments").remove(names.map((n) => `${id}/imports/${n}`));
    const r = await db().from("workspaces").delete().eq("id", id);
    if (r.error) console.log("cleanup", r.error.message);
  }
  for (const id of users) await db().auth.admin.deleteUser(id);
  if (catalog.length) await db().from("permissions").delete().in("key", catalog.map((x) => x.key));
}
