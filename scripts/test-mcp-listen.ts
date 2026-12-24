// /api/mcp: tools.listChanged 를 false 로 광고해 subscriptions/listen 연결이 바로 닫히는지, 익명 gate 규칙이 그대로인지 확인한다.
// 실행: npx -y tsx scripts/test-mcp-listen.ts
import assert from "node:assert/strict";
import { createRequire } from "node:module";
// react-server 조건에서는 next/navigation 을 쓰는 도구 모듈이 깨지고, 조건 없이는 server-only 가 던진다: server-only 만 빈 모듈로 바꾼다
const req = createRequire(import.meta.url);
req.cache[req.resolve("server-only")] = { id: "server-only", filename: "server-only", loaded: true, exports: {}, children: [], paths: [] } as never;
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
const { POST } = await import("../src/app/api/mcp/route");
const call = (body: unknown, extra: Record<string, string> = {}) => POST(new Request("http://localhost/api/mcp", {
  method: "POST", body: JSON.stringify(body),
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": (body as { method: string }).method, ...extra },
}));
const V = "2026-07-28";
const meta = { "io.modelcontextprotocol/protocolVersion": V, "io.modelcontextprotocol/clientInfo": { name: "t", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} };

// 1) listen: 5초 안에 닫히고 오류 아닌 결과를 담는다
const t0 = Date.now();
const res = await call({ jsonrpc: "2.0", id: 1, method: "subscriptions/listen", params: { _meta: meta, notifications: { toolsListChanged: true } } });
const text = await Promise.race([res.text(), new Promise<string>((_, rej) => setTimeout(() => rej(new Error("listen 스트림이 5초 안에 닫히지 않음")), 5000))]);
console.log("listen", res.status, Date.now() - t0, "ms", text.slice(0, 300));
assert.equal(res.status, 200);
assert.match(text, /"result"/); assert.doesNotMatch(text, /"error"/);

// 2) capabilities.tools.listChanged === false
const init = await call({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }, { "mcp-protocol-version": "2025-06-18" });
const initText = await init.text();
console.log("initialize", init.status, initText.slice(0, 300));
assert.equal(init.status, 200);
assert.match(initText, /"tools":\{"listChanged":false\}/);

// 3) 익명: initialize, tools/list 는 200, tools/call 은 401 + resource_metadata
const list = await call({ jsonrpc: "2.0", id: 3, method: "tools/list", params: { _meta: meta } });
const lt = await list.text(); console.log("tools/list", list.status, lt.slice(0, 120)); assert.equal(list.status, 200);
const tc = await call({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { _meta: meta, name: "x", arguments: {} } });
assert.equal(tc.status, 401); assert.match(tc.headers.get("www-authenticate") ?? "", /resource_metadata/);
console.log("ok");
