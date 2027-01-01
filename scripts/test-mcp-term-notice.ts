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
// 사이트: wP 의 g1, g2 는 인증 도메인 w.com 이 있고, wF 의 gF 는 도메인이 없다. mem 계정은 g1 만 볼 수 있다
const tables: Record<string, Record<string, unknown>[]> = {
  widgets: [{ id: "g1", workspace_id: "wP", key: "blog", name: "blog" }, { id: "g2", workspace_id: "wP", key: "shop", name: "shop" }, { id: "gF", workspace_id: "wF", key: "free", name: "free" }],
  send_mail_domains: [{ id: "d1", workspace_id: "wP", domain: "w.com", status: "verified" }],
  send_senders: [{ id: "p", workspace_id: "wP", name: "care", local_part: "care", domain_id: "d1" }],
};
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    const eq = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "") ?? null;
    if (u.pathname.endsWith("/rpc/account_site_ids")) return json(["g1"]);
    if (u.pathname.endsWith("/rpc/account_has_site_permission")) return json(body.p_site === "g1");
    if (tables[last]) {
      const rows = tables[last].filter((r) => [...u.searchParams].every(([k, v]) => !v.startsWith("eq.") || !(k in r) || r[k] === v.slice(3)));
      return json(single ? rows[0] ?? null : rows);
    }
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
// 6. 사이트별 보내는 주소: 읽기, 이 값만 바꾸기, 이벤트, 요금제와 무관
const sites = async (w: string, keys?: string[]) => JSON.parse(text(await call(w, "get_term_notice", {}, keys))).sites;
const owner = (w: string, args: Record<string, unknown>) => tools.update_term_notice(args, { http: { authInfo: { extra: { tok: { ...tok(w), accountId: "o" } } } } });
const member = ["workspace.settings", "site.settings.read"];
assert.deepEqual(await sites("wP", member), [{ site: "blog", name: "blog", from: "site_domain", address: "care@w.com", site_domain_address: "care@w.com" }], "권한 안의 사이트만 읽힌다");
const before = events.length;
assert.ok(!(await call("wP", "update_term_notice", { site: "blog", from: "term" }, member)).isError);
assert.deepEqual((ws.wP.settings.term as { term_from: unknown }).term_from, { g1: true });
assert.deepEqual((await sites("wP", member))[0], { site: "blog", name: "blog", from: "term", address: "noreply@term.quiry.me", site_domain_address: "care@w.com" });
assert.deepEqual(events.slice(before).map((e) => [e.p_type, e.p_payload.keys]), [["workspace.settings_updated", ["term"]]]);
assert.ok(!(await owner("wF", { site: "free", from: "term" })).isError, "Free 도 고른다");
// 7. 거절: 권한 밖 사이트, 사이트 권한 키 없음, 다른 워크스페이스의 사이트, 짝이 없는 인자. 저장과 이벤트가 없다
const n7 = events.length;
for (const [args, keys] of [[{ site: "shop", from: "term" }, member], [{ site: "blog", from: "term" }, ["workspace.settings"]], [{ site: "free", from: "term" }, member]] as const) {
  const x = await call("wP", "update_term_notice", args, [...keys]);
  assert.ok(x.isError && text(x) === "site_not_found", text(x));
}
assert.equal((await call("wP", "update_term_notice", { site: "blog" }, member)).isError, true);
assert.equal((await call("wP", "update_term_notice", { from: "term" }, member)).isError, true);
const { saveTerm } = await import("../src/lib/term-save");
assert.deepEqual(await saveTerm("wP", "acc", { from: { widgetId: "g2", term: true } }, false, await mcpCtx(tok("wP", member))), { ok: false, code: "site_not_found" }, "콘솔과 같은 저장 함수도 권한 밖 사이트를 거절한다");
assert.deepEqual((ws.wP.settings.term as { term_from: unknown }).term_from, { g1: true });
assert.equal(events.length, n7);
console.log("ok", events.length, "events");
srv.close();
