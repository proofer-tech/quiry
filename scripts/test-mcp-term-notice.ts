// MCP 약관 통지 도구 시험: mcpCtx 가 plan 을 싣는지, Partner 에서 바뀌고 events 한 줄이 남는지, Free 에서 partner_only 로 멈추는지. 가짜 PostgREST, DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-term-notice.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const ws: Record<string, { id: string; plan: string; settings: Record<string, unknown> }> = {
  wP: { id: "wP", plan: "partner", settings: { services: { send: true } } },
  wF: { id: "wF", plan: "free", settings: {} },
  wS: { id: "wS", plan: "partner", settings: {} }, // 발송이 꺼진 Partner
};
const events: { p_ws: string; p_type: string; p_payload: Record<string, unknown> }[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    const eq = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "") ?? null;
    if (u.pathname.includes("/rpc/")) { if (last === "emit_event") events.push(body); return json(last === "emit_event" ? 1 : "ok"); }
    if (last === "workspaces") {
      const w = ws[eq("id") ?? ""];
      if (req.method === "PATCH") { Object.assign(w, body); return json([{ id: w.id }]); }
      const row = { ...w, slug: w.id, name: w.id, theme: {}, owner_account_id: "o", deleted_at: null, hide_brand: false };
      return json(single ? row : [row]);
    }
    if (last === "accounts") { const a = { id: eq("id"), email: "x@x.t", locale: "ko" }; return json(single ? a : [a]); }
    json(single ? null : []);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { registerWorkspaceSettings } = await import("../src/lib/mcp/workspace-settings");
const { mcpCtx } = await import("../src/lib/mcp/guard");
type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
registerWorkspaceSettings({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never);
const tok = (w: string, keys = ["workspace.settings"]) => ({ tokenId: "t1", apiTokenId: "t1", apiTokenName: "n", workspaceId: w, accountId: "acc", keys: new Set(keys) });
const call = (w: string, name: string, args: Record<string, unknown> = {}, keys?: string[]) => tools[name](args, { http: { authInfo: { extra: { tok: tok(w, keys) } } } });
const text = (r: { content: { text: string }[] }) => r.content[0].text;

// 1. mcpCtx 가 plan 을 싣는다
assert.equal((await mcpCtx(tok("wP"))).workspace.plan, "partner");
assert.equal((await mcpCtx(tok("wF"))).workspace.plan, "free");
// 2. Partner: 읽기, 바꾸기, events 한 줄(via mcp)
assert.equal(JSON.parse(text(await call("wP", "get_term_notice"))).auto_notice.on, false);
const r = await call("wP", "update_term_notice", { auto_notice: true });
assert.ok(!r.isError, text(r));
assert.equal(JSON.parse(text(await call("wP", "get_term_notice"))).auto_notice.on, true);
assert.deepEqual(events.map((e) => [e.p_ws, e.p_type, e.p_payload.via]), [["wP", "workspace.settings_updated", "mcp"]]);
assert.deepEqual(events[0].p_payload.keys, ["term"]);
// 3. Free: 바꾸기는 partner_only, 이벤트 없음, 읽기는 꺼짐으로 읽힌다
const f = await call("wF", "update_term_notice", { auto_notice: true });
assert.ok(f.isError && text(f).startsWith("partner_only"), text(f));
assert.equal((await call("wF", "update_term_notice", { show_quiry: false })).isError, true);
assert.equal(events.length, 1);
assert.equal(JSON.parse(text(await call("wF", "get_term_notice"))).partner, false);
// 4. 발송이 꺼진 Partner 는 needs_send, with_send 로 켠다
const n = await call("wS", "update_term_notice", { reconfirm: true });
assert.ok(n.isError && text(n).startsWith("needs_send"), text(n));
assert.ok(!(await call("wS", "update_term_notice", { reconfirm: true, with_send: true })).isError);
// 5. 권한 키 없음, 빈 인자
assert.equal((await call("wP", "update_term_notice", { auto_notice: false }, [])).isError, true);
assert.equal((await call("wP", "update_term_notice", {})).isError, true);
console.log("ok", events.length, "events");
srv.close();
