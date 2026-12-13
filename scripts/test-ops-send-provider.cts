// 운영 입구 모킹 시험. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-ops-send-provider.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
process.env.CRON_SECRET = "s3cret";
const updates: Record<string, unknown>[] = []; const eqs: string[][] = []; let found = true;
const b: Record<string, unknown> = {};
let upd = false;
b.select = () => (upd ? Promise.resolve({ data: [{ id: "x" }], error: null }) : b); b.limit = () => Promise.resolve({ data: found ? [{ id: "11111111-1111-1111-1111-111111111111", slug: "acme" }] : [], error: null });
b.eq = (k: string, v: string) => { eqs.push([k, v]); return b; };
b.update = (v: Record<string, unknown>) => { updates.push(v); upd = true; return b; };
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: () => { upd = false; return b; } }), must: (r: { data: unknown }) => r.data };
const sesPath = require.resolve("../src/lib/ses-tenant"); require("../src/lib/ses-tenant");
const enabled: string[] = [];
require.cache[sesPath]!.exports = { enableSes: async (id: string) => { enabled.push(id); return { name: "ws-" + id, id: "tn", arn: "arn:x" }; } };
const call = async (auth: string | null, body: unknown) => {
  const { POST } = require("../src/app/api/ops/send-provider/route");
  const h: Record<string, string> = { "content-type": "application/json" }; if (auth) h.authorization = auth;
  const r = await POST(new Request("http://x/api/ops/send-provider", { method: "POST", headers: h, body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { s: r.status as number, j: await r.json() };
};
(async () => {
  ok((await call(null, { workspace: "acme", provider: "ses" })).s === 401 && (await call("Bearer wrong", { workspace: "acme", provider: "ses" })).s === 401 && !enabled.length, "비밀 없음/틀림 -> 401, enableSes 안 부름");
  ok((await call("Bearer s3cret", "not json")).s === 400 && (await call("Bearer s3cret", { workspace: "acme", provider: "x" })).s === 400 && (await call("Bearer s3cret", { provider: "ses" })).s === 400, "잘못된 본문 -> 400");
  const r = await call("Bearer s3cret", { workspace: "acme", provider: "ses" });
  ok(r.s === 200 && enabled.join() === "11111111-1111-1111-1111-111111111111" && r.j.tenant.arn === "arn:x" && eqs.at(-1)!.join() === "slug,acme", "ses 요청 -> slug 조회 후 enableSes, tenant 응답");
  await call("Bearer s3cret", { workspace: "11111111-1111-1111-1111-111111111111", provider: "ses" });
  ok(eqs.at(-1)![0] === "id", "uuid 는 id 로 조회");
  enabled.length = 0;
  ok((await call("Bearer s3cret", { workspace: "acme", provider: "resend" })).s === 400 && !enabled.length && !updates.length, "resend 요청 -> 400, 아무것도 바꾸지 않는다");
  ok((await call("Bearer s3cret", { workspace: "acme" })).s === 200 && enabled.length === 1, "provider 없이도 tenant 를 다시 만든다");
  found = false;
  ok((await call("Bearer s3cret", { workspace: "nope", provider: "ses" })).s === 404, "없는 워크스페이스 -> 404");
})();
