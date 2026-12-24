// 접속 기록 연결 시험: 공개 API, MCP, 위젯, 콘솔 래퍼가 요청 한 번에 행 하나를 남기고, insert 실패에도 응답이 그대로인지, 폴링은 남기지 않는지 본다. DB 불필요(가짜 PostgREST).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-access-hooks.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";

let rows: Record<string, unknown>[] = [];
let failInsert = false;
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"); const t = u.pathname.split("/").pop()!;
  let body = ""; req.on("data", (c) => (body += c));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (t === "access_logs" && req.method === "POST") {
      if (failInsert) { res.statusCode = 500; return res.end(JSON.stringify({ message: "boom" })); }
      rows.push(JSON.parse(body)); res.statusCode = 201; return res.end();
    }
    res.setHeader("content-range", "*/0"); res.end(u.pathname.includes("/rpc/") ? "0" : "[]");
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
const { logged, noteWho } = await import("../src/lib/access-log");
const api = await import("../src/app/api/v1/terms/[itemId]/route");
const widget = await import("../src/app/api/widget/[op]/route");

const wait = async (n: number) => { for (let i = 0; i < 100 && rows.length < n; i++) await new Promise((r) => setTimeout(r, 20)); await new Promise((r) => setTimeout(r, 50)); };
const hdr = { "x-forwarded-for": "9.9.9.9, 1.1.1.1", "user-agent": "ua/test" };
const one = (kind: string, path: string) => {
  assert.equal(rows.length, 1, `${kind} rows`);
  const r = rows[0]; assert.equal(r.kind, kind); assert.equal(r.path, path); assert.equal(r.ip, "9.9.9.9"); assert.equal(r.user_agent, "ua/test");
  assert.ok(!JSON.stringify(r).includes("SECRETQ") && !JSON.stringify(r).includes("TOKSECRET"));
  rows = []; return r;
};

// (1) 공개 API: 쿼리스트링 없음, 상태 기록
let res = await api.GET(new Request("https://quiry.me/api/v1/terms/nope?k=SECRETQ", { headers: hdr }), { params: Promise.resolve({ itemId: "nope" }) });
assert.equal(res.status, 400); await wait(1); assert.equal(one("api", "/api/v1/terms/nope").status, 400);

// (2) MCP: 라우트와 mcp/auth 는 next 전체를 끌어와 여기서는 못 불러온다. 소스로 확인하고, throttle 이 noteWho 를 부르는지도 소스로 본다. 토큰 값은 행 어디에도 없다
const src = readFileSync(new URL("../src/app/api/mcp/route.ts", import.meta.url), "utf8");
assert.match(src, /logged\("mcp", gate\)/); assert.match(src, /export \{ logGate as GET, logGate as POST, logGate as DELETE \}/);
assert.match(readFileSync(new URL("../src/lib/mcp/auth.ts", import.meta.url), "utf8"), /noteWho\(\{ accountId: tok\.accountId, workspaceId: tok\.workspaceId \}\)/);
const tk = logged("mcp", async (r: Request) => { noteWho({ accountId: "a2", workspaceId: "w2" }); return new Response(null, { status: 200 }); });
await tk(new Request("https://quiry.me/api/mcp?k=SECRETQ", { method: "POST", headers: { ...hdr, authorization: "Bearer TOKSECRET" } }));
await wait(1); const m = one("mcp", "/api/mcp"); assert.equal(m.account_id, "a2"); assert.equal(m.workspace_id, "w2");

// (3) 위젯 방문자: 발송 계열 한 줄, 폴링(heartbeat)은 없음
res = await widget.POST(new Request("https://quiry.me/api/widget/boot", { method: "POST", headers: hdr, body: "{\"body\":\"SECRETQ\"}" }), { params: Promise.resolve({ op: "boot" }) });
assert.equal(res.status, 401); await wait(1); one("widget", "/api/widget/boot");
await widget.POST(new Request("https://quiry.me/api/widget/heartbeat", { method: "POST", headers: hdr }), { params: Promise.resolve({ op: "heartbeat" }) });
await new Promise((r) => setTimeout(r, 150)); assert.equal(rows.length, 0, "heartbeat 는 남기지 않는다");

// (4) 콘솔 래퍼: 신원 칸(account, workspace)이 행에 들어가고, 던지는 핸들러는 500 으로 남기고 다시 던진다
const con = logged("console", async (_r: Request) => { noteWho({ accountId: "a1", workspaceId: "w1" }); return Response.json({ ok: 1 }); });
res = await con(new Request("https://quiry.me/api/console/x/y", { method: "POST", headers: hdr }));
await wait(1); const c = one("console", "/api/console/x/y"); assert.equal(c.account_id, "a1"); assert.equal(c.workspace_id, "w1"); assert.equal(c.status, 200);
await assert.rejects(logged("console", async (_r: Request) => { throw new Error("x"); })(new Request("https://quiry.me/a", { headers: hdr })));
await wait(1); assert.equal(one("console", "/a").status, 500);

// (5) insert 가 실패해도 응답은 그대로 성공
failInsert = true;
res = await con(new Request("https://quiry.me/api/console/x/y", { method: "POST", headers: hdr }));
assert.equal(res.status, 200); assert.deepEqual(await res.json(), { ok: 1 });
await new Promise((r) => setTimeout(r, 150)); assert.equal(rows.length, 0);
console.log("ok");
srv.close(); process.exit(0);
