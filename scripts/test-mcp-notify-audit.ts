// MCP 알림 쓰기 audit 시험. 가짜 PostgREST(메모리)에 src/lib/mcp/notifications.ts 를 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-notify-audit.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const AD = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", MISSING = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const adapters: Record<string, Record<string, unknown>> = { [AD]: { id: AD, workspace_id: "wA", kind: "webhook", widget_id: null, enabled: true, config: { url: "https://a.test/x", secret: "SECRET-VALUE" } } };
const events: { p_type: string; p_payload: Record<string, unknown> }[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    const eq = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "") ?? null;
    if (u.pathname.includes("/rpc/")) {
      if (last === "emit_event") { events.push(body); return json(1); }
      if (last === "account_has_site_permission") return json(true);
      return json("ok");
    }
    if (last === "workspaces") { const w = { id: "wA", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "o", deleted_at: null }; return json(single ? w : [w]); }
    if (last === "accounts") { const a = { id: eq("id"), email: "x@x.t", locale: "ko" }; return json(single ? a : [a]); }
    if (last === "channel_adapters") {
      const a = adapters[eq("id") ?? ""];
      if (req.method === "POST") { adapters.N = { id: "N", ...body }; return json(single ? { id: "N" } : [{ id: "N" }]); }
      if (req.method === "PATCH") { if (!a) return json([]); Object.assign(a, body); return json([{ id: a.id }]); }
      if (req.method === "DELETE") { if (!a) return json([]); delete adapters[a.id as string]; return json([{ id: a.id }]); }
      return json(a ? (single ? a : [a]) : single ? null : []);
    }
    json(single ? null : []);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { registerNotifications } = await import("../src/lib/mcp/notifications");
type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
registerNotifications({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never);
const call = (name: string, args: Record<string, unknown>) =>
  tools[name](args, { http: { authInfo: { extra: { tok: { tokenId: "t1", workspaceId: "wA", accountId: "acc", keys: new Set(["notification.adapter.manage", "notification.rule.manage", "notification.subscribe.self"]) } } } } });
const types = () => events.map((e) => e.p_type);

// 성공하면 한 줄
await call("set_adapter_enabled", { id: AD, enabled: false });
assert.deepEqual(types(), ["channel_adapter.updated"]);
// 같은 요청을 두 번 받아도 상태가 같고 이벤트 payload 도 같다(소비자는 trace 뿐이라 멱등)
const first = JSON.stringify(events[0].p_payload);
await call("set_adapter_enabled", { id: AD, enabled: false });
assert.equal(adapters[AD].enabled, false); assert.equal(JSON.stringify(events[1].p_payload), first.replace(/"token_id":"t1"/, '"token_id":"t1"'));
// 실패하면 이벤트 없음(없는 어댑터)
const n = events.length;
await call("set_adapter_enabled", { id: MISSING, enabled: true });
await call("delete_webhook", { id: MISSING });
await call("add_webhook", { url: "http://insecure.test" });
assert.equal(events.length, n, "실패는 이벤트 없음");
// 추가, 주소 변경, 삭제
await call("add_webhook", { url: "https://b.test/h" });
await call("update_webhook_url", { id: AD, url: "https://c.test/h" });
await call("delete_webhook", { id: AD });
assert.deepEqual(types().slice(n), ["channel_adapter.created", "channel_adapter.updated", "channel_adapter.deleted"]);
// 시크릿과 주소 값은 payload 에 없다
const all = JSON.stringify(events);
assert.ok(!all.includes("SECRET-VALUE") && !all.includes("c.test") && !all.includes("b.test"), "payload 에 시크릿과 주소 없음");
await call("save_notification_rules", { delaySec: 5 });
assert.equal(types().at(-1), "workspace.settings_updated");
console.log("ok", types().length, "events");
srv.close();
