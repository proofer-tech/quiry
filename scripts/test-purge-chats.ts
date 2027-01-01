// 문의 파기 시험(마지막 연락 3년). 작은 가짜 PostgREST 서버(메모리)에 실제 privacy.ts 의 purgeStaleChats 를 붙인다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-purge-chats.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { checkSeed, schemaError, split } from "./purge-schema";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const T: Record<string, Record<string, unknown>[]> = {
  conversations: [
    { id: "old", workspace_id: "w", last_message_at: ago(1096), created_at: ago(1200) },
    { id: "young", workspace_id: "w", last_message_at: ago(1094), created_at: ago(1200) }, // 시작은 오래전이어도 마지막 연락이 3년 안
    { id: "nolast", workspace_id: "w", last_message_at: null, created_at: ago(1100) },
  ],
  messages: [{ id: "m1", conversation_id: "old" }, { id: "m2", conversation_id: "young" }],
  form_responses: [
    { id: "r-old", conversation_id: "old", submitted_at: ago(1096), created_at: ago(1096) },
    { id: "r-young-in-old", conversation_id: "old", submitted_at: ago(10), created_at: ago(10) }, // 대화가 파기되면 같이 지운다
    { id: "r-young", conversation_id: "young", submitted_at: ago(1094), created_at: ago(1094) },
    { id: "o-old", conversation_id: null, submitted_at: ago(1096), created_at: ago(1096) },
    { id: "o-young", conversation_id: null, submitted_at: ago(1094), created_at: ago(1094) },
    { id: "o-draft-old", conversation_id: null, submitted_at: null, created_at: ago(1096) },
  ],
  events: [{ id: 1, aggregate_id: "old" }, { id: 2, aggregate_id: "young" }, { id: 3, aggregate_id: "nolast" }],
};
checkSeed(T);
// PostgREST 필터 한 조각 "col.op.val" 또는 and(...) 를 행에 적용한다
const term = (t: string, r: Record<string, unknown>): boolean => {
  if (t.startsWith("and(")) return split(t.slice(4, -1)).every((x) => term(x, r));
  const [c, op, ...v] = t.split("."); const val = v.join(".");
  if (op === "is") return r[c] === null;
  if (op === "lt") return r[c] != null && String(r[c]) < val;
  throw new Error("op " + op);
};
const match = (u: URL, r: Record<string, unknown>) => [...u.searchParams].every(([k, v]) => {
  if (["select", "limit", "order", "offset"].includes(k)) return true;
  if (k === "or") return split(v.slice(1, -1)).some((x) => term(x, r));
  if (v.startsWith("in.(")) return v.slice(4, -1).split(",").includes(String(r[k]));
  if (v === "is.null") return r[k] === null;
  throw new Error("filter " + k + "=" + v);
});
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"); const t = u.pathname.split("/").pop()!;
  req.resume();
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (u.pathname.includes("/storage/")) return res.end("[]");
    const bad = schemaError(u, null);
    if (bad) { res.statusCode = bad.status; return res.end(JSON.stringify(bad.body)); }
    const rows = T[t];
    if (!rows) return res.end("[]");
    const hit = rows.filter((r) => match(u, r));
    if (req.method === "DELETE") { T[t] = rows.filter((r) => !hit.includes(r)); res.setHeader("content-range", `*/${hit.length}`); return res.end(); }
    res.end(JSON.stringify(hit));
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { purgeStaleChats } = await import("../src/lib/privacy");
const c = await purgeStaleChats();
const ids = (t: string) => T[t].map((r) => r.id).sort();
assert.deepEqual(ids("conversations"), ["young"]);
assert.deepEqual(ids("messages"), ["m2"]);
assert.deepEqual(ids("events"), [2]); // 지운 대화에 붙은 이벤트만 함께 지운다
assert.deepEqual(ids("form_responses"), ["o-young", "r-young"]);
assert.equal(c.conversations, 2); assert.equal(c.form_responses, 4);
console.log("ok", c);
srv.close();
