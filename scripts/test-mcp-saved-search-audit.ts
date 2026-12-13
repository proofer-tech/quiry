// MCP 저장한 검색 audit 시험. 가짜 PostgREST(메모리)에 src/lib/mcp/contact-admin.ts 를 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-saved-search-audit.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", MISSING = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const rows: Record<string, Record<string, unknown>> = {};
const events: { p_type: string; p_agg_id: string; p_payload: Record<string, unknown> }[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/rpc/")) { if (last === "emit_event") events.push(body); return json(last === "emit_event" ? 1 : "ok"); }
    if (last === "workspaces") { const w = { id: "wA", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "o", deleted_at: null }; return json(single ? w : [w]); }
    if (last === "accounts") { const a = { id: "acc", email: "x@x.t", locale: "ko" }; return json(single ? a : [a]); }
    if (last === "saved_searches") {
      if (req.method === "POST") { rows[ID] = { id: ID, ...body }; return json(single ? rows[ID] : [rows[ID]]); }
      if (req.method === "DELETE") { const id = u.searchParams.get("id")?.replace(/^eq\./, "") ?? ""; const r = rows[id]; delete rows[id]; return json(r ? [{ id }] : []); }
    }
    json(single ? null : []);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const mod = await import("../src/lib/mcp/contact-admin");
type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
(mod as unknown as Record<string, (s: unknown) => void>)[Object.keys(mod).find((k) => k.startsWith("register"))!]({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } });
const call = (name: string, args: Record<string, unknown>) =>
  tools[name](args, { http: { authInfo: { extra: { tok: { tokenId: "t1", workspaceId: "wA", accountId: "acc", keys: new Set(["contact.read"]) } } } } });

await call("save_search", { name: "급한 고객" });
assert.deepEqual(events.map((e) => e.p_type), ["saved_search.created"]);
assert.equal(events[0].p_agg_id, ID); assert.equal(events[0].p_payload.name, "급한 고객"); assert.equal(events[0].p_payload.visibility, "internal");
await call("delete_search", { id: ID });
assert.equal(events.at(-1)!.p_type, "saved_search.deleted");
// 이미 지운 검색을 다시 지우면(같은 요청 두 번) 상태 그대로, 이벤트 추가 없음
const n = events.length;
await call("delete_search", { id: ID });
await call("delete_search", { id: MISSING });
assert.equal(events.length, n, "없는 검색은 이벤트 없음");
assert.deepEqual(rows, {});
console.log("ok", events.length, "events");
srv.close();
