// /api/v1/consents 의 사이트 시험: 사이트가 하나면 site 없이 되고, 둘이면 항목 키에 site 가 필요하다(본문 없는 500 이 아니라 site_required). PostgREST 대역, DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-consent-api-site.ts
import assert from "node:assert/strict";
import Module from "node:module";
// 라우트가 끌고 오는 next/navigation 은 react-server 조건에서 읽히지 않아 빈 객체로 바꾼다(이 시험은 쓰지 않는다)
const M = Module as unknown as { _load: (req: string, ...rest: unknown[]) => unknown };
const load = M._load;
M._load = (req, ...rest) => (/next[\/]navigation(\.js)?$/.test(req) ? {} : load(req, ...rest));
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const IA = "11111111-1111-1111-1111-111111111111", IB = "22222222-2222-2222-2222-222222222222";
const C = "cccccccc-cccc-cccc-cccc-cccccccccccc";
let sites = 1;
const grants: string[] = [];
const rows = (table: string): Record<string, unknown>[] => {
  if (table === "api_tokens") return [{ id: "tk", name: "n", workspace_id: "w", permission_keys: ["term.read", "term.write"], created_by: "acc", revoked_at: null }];
  if (table === "workspaces") return [{ id: "w", slug: "w", name: "W", settings: {}, owner_account_id: "acc", locked_at: null }];
  if (table === "accounts") return [{ id: "acc", email: "a@x.co", locale: "ko" }];
  if (table === "widgets") return [{ id: A, workspace_id: "w", key: "alpha", name: "Alpha" }, { id: B, workspace_id: "w", key: "beta", name: "Beta" }].slice(0, sites);
  if (table === "consent_items") return [{ id: IA, workspace_id: "w", widget_id: A, template_key: "marketing_email", name: "A" }, { id: IB, workspace_id: "w", widget_id: B, template_key: "marketing_email", name: "B" }].slice(0, sites);
  if (table === "contacts") return [{ id: C, merged_into: null }];
  return [];
};
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(u)), last = url.pathname.split("/").pop()!;
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
  if (url.pathname.includes("/rpc/")) {
    if (last === "account_permissions") return json(["term.read", "term.write"]);
    if (last === "api_call_take") return json(0);
    if (last === "cmd_consent") { grants.push(JSON.parse(String(init?.body)).p_args.item_id); return json({ event_id: 1 }); }
    return json(null);
  }
  let r = rows(last);
  for (const [k, v] of url.searchParams) { const m = /^eq\.(.*)$/.exec(v); if (m && r[0] && k in r[0]) r = r.filter((x) => x[k] === m[1]); }
  // maybeSingle 은 GET 에서 배열을 받아 클라이언트가 고른다: 둘 이상이면 PGRST116
  return json(new Headers(init?.headers).get("accept")?.includes("object") ? r[0] ?? null : r);
}) as typeof fetch;

(async () => {
  const { GET, POST } = await import("../src/app/api/v1/consents/route");
  const headers = { authorization: "Bearer t", "content-type": "application/json" };
  const post = async (body: Record<string, unknown>, item = "marketing_email") => {
    const res = await POST(new Request("http://x/api/v1/consents", { method: "POST", headers, body: JSON.stringify({ ...body, entries: [{ contact_id: C, item, action: "grant" }] }) }));
    return { status: res.status, r: ((await res.json()) as { results: { ok: boolean; error?: string }[] }).results[0] };
  };
  const get = async (q: string) => { const res = await GET(new Request(`http://x/api/v1/consents?contact_id=${C}${q}`, { headers })); return { status: res.status, b: (await res.json()) as { error?: string; items?: { item_id: string }[] } }; };
  const ids = async (q: string) => (await get(q)).b.items!.map((i) => i.item_id);

  // 사이트 하나: site 없이 지금처럼
  assert.equal((await post({})).status, 201);
  assert.deepEqual(grants.splice(0), [IA]);
  assert.deepEqual(await ids("&item=marketing_email"), [IA]);

  // 사이트 둘
  sites = 2;
  const no = await post({});
  assert.deepEqual([no.status, no.r.error], [400, "site_required"]);
  const g = await get("&item=marketing");
  assert.deepEqual([g.status, g.b.error], [400, "site_required"]);
  assert.equal((await post({ site: "beta" }, "marketing")).status, 201);
  assert.equal((await post({ site: "alpha" })).status, 201);
  assert.equal((await post({}, IB)).status, 201); // 항목 id 는 site 없이
  assert.deepEqual(grants.splice(0), [IB, IA, IB]);
  assert.equal((await post({ site: "nope" })).r.error, "site_not_found");
  assert.deepEqual([(await get("&site=nope")).status, (await get("&site=nope&item=marketing_email")).status], [404, 404]);
  assert.deepEqual(await ids("&site=beta&item=marketing_email"), [IB]);
  assert.deepEqual(await ids("&site=beta"), [IB]);
  assert.deepEqual(await ids(""), [IA, IB]);
  assert.deepEqual(grants, []);
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
