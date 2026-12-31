// 병합을 여러 번 거친 고객의 삭제 시험. 작은 가짜 PostgREST 서버(메모리)에 실제 deleteContactData 를 붙인다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-delete-merged.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type Row = Record<string, unknown>;
const person = (id: string, merged_into: string | null, workspace_id = "w"): Row => ({ id, workspace_id, merged_into, name: `이름 ${id}`, memo: `메모 ${id}`, external_id: `번호 ${id}`, deleted_at: null });
// a -> b -> c 로 병합했고, a2 도 b 에 병합했다. z 는 상관없는 고객, y 는 z 에 병합한 고객이다
const contacts = [person("a", "b"), person("a2", "b"), person("b", "c"), person("c", null), person("y", "z"), person("z", null)];
const T: Record<string, Row[]> = { contacts };
let eventIds: string[] = [];
const META = ["select", "limit", "order", "offset"];
const match = (u: URL, r: Row) => [...u.searchParams].every(([k, v]) => {
  if (META.includes(k)) return true;
  if (v.startsWith("eq.")) return String(r[k]) === v.slice(3);
  if (v.startsWith("neq.")) return String(r[k]) !== v.slice(4);
  if (v.startsWith("in.(")) return v.slice(4, -1).split(",").includes(String(r[k]));
  throw new Error(`filter ${k}=${v}`);
});
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"), t = u.pathname.split("/").pop()!;
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (t === "emit_event") { eventIds = JSON.parse(raw).p_payload.contact_ids; return res.end("1"); }
    const hit = (T[t] ?? []).filter((r) => match(u, r));
    if (req.method === "PATCH") for (const r of hit) Object.assign(r, JSON.parse(raw));
    if (req.method === "DELETE") T[t] = (T[t] ?? []).filter((r) => !hit.includes(r));
    res.setHeader("content-range", `*/${hit.length}`);
    res.end(req.method === "GET" ? JSON.stringify(hit) : "");
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { deleteContactData } = await import("../src/lib/privacy");
const counts = await deleteContactData("w", "c");
for (const id of ["a", "a2", "b", "c"]) {
  const r = contacts.find((x) => x.id === id)!;
  assert.deepEqual([r.name, r.memo, r.external_id], [null, null, null], `${id}: 이름, 메모, 고객 번호가 비어야 한다`);
  assert.ok(r.deleted_at, `${id}: deleted_at 이 있어야 한다`);
}
for (const id of ["y", "z"]) assert.deepEqual(contacts.find((x) => x.id === id), person(id, id === "y" ? "z" : null), `${id}: 다른 묶음은 그대로다`);
assert.deepEqual([...eventIds].sort(), ["a", "a2", "b", "c"], "삭제 이벤트에 묶음 전체가 담긴다");
assert.equal(counts.contacts_soft_deleted, 4);
console.log("delete-merged: ok");
srv.close();
