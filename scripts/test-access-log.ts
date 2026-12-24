// 접속 기록 시험: 기록 함수의 저장 항목과 실패 삼킴, runPurge 의 3개월 삭제. 작은 가짜 PostgREST 서버(메모리)를 쓴다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-access-log.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
let rows: Record<string, unknown>[] = [{ id: 1, at: ago(100) }, { id: 2, at: ago(95) }, { id: 3, at: ago(80) }, { id: 4, at: ago(1) }];
let failInsert = false, failDelete = false;
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"); const t = u.pathname.split("/").pop()!;
  let body = ""; req.on("data", (c) => (body += c));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (t !== "access_logs") { res.setHeader("content-range", "*/0"); return res.end(u.pathname.includes("/rpc/") ? "0" : "[]"); }
    if (req.method === "POST") {
      if (failInsert) { res.statusCode = 500; return res.end(JSON.stringify({ message: "boom" })); }
      rows.push(JSON.parse(body)); res.statusCode = 201; return res.end();
    }
    if (req.method === "DELETE") {
      if (failDelete) { res.statusCode = 500; return res.end(JSON.stringify({ message: "nope" })); }
      const lt = u.searchParams.get("at")!.replace(/^lt\./, "");
      const hit = rows.filter((r) => String(r.at) < lt); rows = rows.filter((r) => !hit.includes(r));
      res.setHeader("content-range", `*/${hit.length}`); return res.end();
    }
    res.end("[]");
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
const { recordAccess } = await import("../src/lib/access-log");
const { runPurge } = await import("../src/lib/privacy");

// (1) 쿼리스트링 제거, 쿠키와 authorization 값은 어느 열에도 없음
rows = [];
const req = new Request("https://quiry.me/api/v1/x?token=SECRET123&a=1", { method: "POST", headers: { cookie: "sb=COOKIEVAL", authorization: "Bearer TOKVAL", "user-agent": "ua/1", "x-forwarded-for": "1.2.3.4, 5.6.7.8" }, body: "BODYVAL" });
await recordAccess(req, "api", { workspaceId: "w1", status: 200 });
assert.equal(rows.length, 1);
const r = rows[0] as Record<string, unknown>;
assert.equal(r.path, "/api/v1/x"); assert.equal(r.ip, "1.2.3.4"); assert.equal(r.method, "POST"); assert.equal(r.kind, "api");
const dump = JSON.stringify(r);
for (const s of ["SECRET123", "COOKIEVAL", "TOKVAL", "BODYVAL"]) assert.ok(!dump.includes(s), s);
await recordAccess(new Headers(), "console", { path: "/a?b=SECRET#c", method: "GET" });
assert.equal(rows[1].path, "/a");
await recordAccess(req, "api", { visitorId: "v".repeat(500) }); assert.equal((rows[2].visitor_id as string).length, 100);

// (2) insert 실패와 예외는 삼킨다
failInsert = true;
await recordAccess(req, "api"); // 서버 오류
process.env.SUPABASE_URL = "http://127.0.0.1:1"; // 연결 실패는 fetch 가 던진다
await recordAccess(req, "api");
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
failInsert = false;

// (3) 3개월 지난 행만 삭제, 실패는 errors 로
rows = [{ id: 1, at: ago(100) }, { id: 2, at: ago(95) }, { id: 3, at: ago(80) }, { id: 4, at: ago(1) }];
const p = await runPurge();
assert.deepEqual(rows.map((x) => x.id), [3, 4]); assert.equal(p.counts.access_logs, 2); assert.deepEqual(p.errors, []);
rows = [{ id: 1, at: ago(100) }]; failDelete = true;
const q = await runPurge();
assert.ok(q.errors.some((e) => e.startsWith("access_logs:")), String(q.errors)); assert.equal(rows.length, 1);
console.log("ok");
srv.close();
