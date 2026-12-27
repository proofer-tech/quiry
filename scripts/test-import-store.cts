// 올린 파일과 계획의 보관(src/lib/import-store.ts)과 반영의 시작(applyChunk): 만료, 파기, 시작에 넘기는 값, 0번 재전송, 켜는 순서.
// DB 불필요: PostgREST 와 Storage 를 흉내 내는 가짜 서버. 실제 DB 와 화면 API 는 test-import-console.ts 가 본다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-store.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Plan } from "../src/lib/import";

const files = new Map<string, { body: string; created_at: string }>();
const imports: Record<string, unknown>[] = [];
const calls: { fn: string; args: Record<string, unknown> }[] = [];
let overLimit = false;
const srv = createServer(async (req, res) => {
  const u = new URL(req.url!, "http://x");
  let body = "";
  for await (const c of req) body += c;
  const send = (v: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(typeof v === "string" ? v : JSON.stringify(v)); };
  if (u.pathname === "/storage/v1/object/list/attachments") {
    const prefix = (JSON.parse(body) as { prefix: string }).prefix, names = new Map<string, unknown>();
    for (const [path, f] of files) {
      if (prefix && !path.startsWith(`${prefix}/`)) continue;
      const [head, ...rest] = path.slice(prefix ? prefix.length + 1 : 0).split("/");
      names.set(head, rest.length ? { name: head, id: null } : { name: head, id: path, created_at: f.created_at });
    }
    return send([...names.values()]);
  }
  if (u.pathname === "/storage/v1/object/attachments" && req.method === "DELETE") {
    for (const p of (JSON.parse(body) as { prefixes: string[] }).prefixes) files.delete(p);
    return send([]);
  }
  if (u.pathname.startsWith("/storage/v1/object/attachments/")) {
    const path = decodeURIComponent(u.pathname.slice("/storage/v1/object/attachments/".length));
    if (req.method === "GET") return files.has(path) ? send(files.get(path)!.body) : send({ message: "not found" }, 404);
    files.set(path, { body, created_at: new Date().toISOString() });
    return send({ Key: path });
  }
  const rpc = u.pathname.match(/\/rpc\/(\w+)$/)?.[1];
  if (rpc) {
    const args = JSON.parse(body) as Record<string, unknown>;
    calls.push({ fn: rpc, args });
    if (rpc === "cmd_import_begin") {
      if (overLimit) return send({ message: "over_limit:1001:1000" }, 400);
      imports.push({ id: "i1", kind: "contacts", workspace_id: args.p_ws, plan_token: args.p_token });
      return send(JSON.stringify("i1"));
    }
    return send({});
  }
  send(imports.filter((r) => [...u.searchParams].every(([k, v]) => !v.startsWith("eq.") || String(r[k]) === v.slice(3))));
});

(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const S = await import("../src/lib/import-store");
  const { applyChunk } = await import("../src/lib/import");
  const token = "11111111-1111-1111-1111-111111111111";
  const plan = { v: 1 as const, kind: "contacts" as const, file_name: "t.csv", header: [], skips: [], chunks: [[], []], summary: { rows: 7, contacts_created: 5 } } as unknown as Plan;

  // 보관과 만료
  const stored = { ...plan, by: "a", sha256: "h", expires_at: S.expiresAt() };
  await S.savePlan("w", token, stored);
  assert.equal((await S.loadPlan("w", token))?.by, "a");
  assert.equal(await S.loadPlan("other", token), null, "다른 워크스페이스에서는 열리지 않는다");
  await S.saveSource("w", token, { text: "x", name: "t.csv", from: "lead", site: null, answers: {}, by: "a", sha256: "h", created_at: "2026-01-01", expires_at: new Date(Date.now() - 1).toISOString(), total: 1 });
  assert.equal(await S.loadSource("w", token), null, "만료된 것은 열리지 않는다");
  assert.equal(files.size, 0, "만료된 것은 원본과 계획을 함께 지운다");

  // 시작: 토큰, 만료, 해시, 줄 수, 새 고객 수를 넘긴다. 켜는 일은 시작 뒤, 첫 조각 전
  const run = (n: number, importId: string | null) => applyChunk({ ws: "w", account: "a", via: "console", plan: stored, importId, n, token, begun: async () => { calls.push({ fn: "begun", args: {} }); } });
  overLimit = true;
  await assert.rejects(run(0, null), /over_limit:1001:1000/);
  assert.deepEqual(calls.map((c) => c.fn), ["cmd_import_begin"], "거절되면 켜지 않는다");
  overLimit = false;
  calls.length = 0;
  assert.equal((await run(0, null)).import_id, "i1");
  assert.deepEqual(calls.map((c) => c.fn), ["cmd_import_begin", "begun", "cmd_import_chunk"]);
  const a = calls[0].args;
  assert.deepEqual([a.p_token, a.p_expires, a.p_sha256, a.p_rows, a.p_new], [token, stored.expires_at, "h", 7, 5]);
  calls.length = 0;
  assert.equal((await run(0, null)).import_id, "i1", "0번을 다시 보내면 새로 시작하지 않는다");
  assert.deepEqual(calls.map((c) => c.fn), ["begun", "cmd_import_chunk"]);

  // 파기: 하루가 지난 것만
  const old = new Date(Date.now() - 25 * 3600_000).toISOString();
  files.set("w/imports/old.src", { body: "", created_at: old });
  files.set("w/imports/old.result.csv", { body: "", created_at: old });
  files.set("w/imports/new.json", { body: "", created_at: new Date().toISOString() });
  assert.equal(await S.purgeStalePlans(), 2);
  assert.deepEqual([...files.keys()], ["w/imports/new.json"]);

  // 고객 설정의 최근 가져오기 줄(원문 8): 시간대, 오늘과 내일, 멈춘 것, 지난 것
  const { importRecentText: line } = await import("../src/lib/import-props");
  const at = "2026-12-27T07:12:00.000Z", until = "2026-12-28T07:12:00.000Z", kst = "Asia/Seoul";
  const row = { status: "applied" as const, at, contacts: 1281, undo_until: until };
  assert.deepEqual(line("ko", row, kst, new Date("2026-12-27T08:00:00Z")), { text: "12월 27일 오후 4:12 · 고객 1,281명", sub: "내일 오후 4:12까지 되돌리기" });
  assert.equal(line("ko", row, kst, new Date("2026-12-27T15:01:00Z")).sub, "오늘 오후 4:12까지 되돌리기");
  assert.equal(line("ko", row, "America/New_York", new Date("2026-12-28T04:59:00Z")).sub, "내일 오전 2:12까지 되돌리기");
  assert.deepEqual(line("ko", { ...row, status: "running", contacts: 640 }, kst, new Date("2026-12-27T08:00:00Z")), { text: "가져오다 멈춤 · 고객 640명까지", sub: "내일 오후 4:12까지 되돌리기" });
  assert.equal(line("ko", { ...row, undo_until: null }, kst).sub, null);

  console.log("ok test-import-store");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
