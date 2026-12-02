// MCP 사이트 관리 도구 시험. 가짜 PostgREST 서버(메모리)에 실제 코드(src/lib/mcp/sites.ts, site-ops.ts)를 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-sites.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const S1 = "11111111-1111-1111-1111-111111111111", S2 = "22222222-2222-2222-2222-222222222222", SB = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
// 계정 m: 사이트 S1 에만 site.manage, site.design(범위 선택). a: 모든 사이트(site.manage). x: 키 없음
const grants: Record<string, { keys: string[]; sites: string[] | "all" }> = { m: { keys: ["site.manage", "site.design", "site.settings.read"], sites: [S1] }, a: { keys: ["site.manage"], sites: "all" }, x: { keys: [], sites: [] } };
const widgets: Record<string, Record<string, unknown>> = {
  [S1]: { id: S1, workspace_id: "wA", key: "one", identity_secret: "old-secret", created_at: 1 },
  [S2]: { id: S2, workspace_id: "wA", key: "two", identity_secret: "s2", created_at: 2 },
  [SB]: { id: SB, workspace_id: "wB", key: "bee", identity_secret: "sb", created_at: 3 },
};
const events: Record<string, unknown>[] = [];
const sitesOf = (acc: string, key: string) => { const g = grants[acc]; if (!g?.keys.includes(key)) return []; return Object.values(widgets).filter((w) => w.workspace_id === "wA" && (g.sites === "all" || g.sites.includes(w.id as string))).map((w) => w.id as string); };
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown, h: Record<string, string> = {}) => { res.setHeader("content-type", "application/json"); Object.entries(h).forEach(([k, x]) => res.setHeader(k, x)); res.end(JSON.stringify(v)); };
    const eq = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "") ?? null;
    if (u.pathname.includes("/rpc/")) {
      if (last === "account_has_site_permission") return json(body.p_site === null ? grants[body.p_account]?.sites === "all" && grants[body.p_account].keys.includes(body.p_keys[0]) : sitesOf(body.p_account, body.p_keys[0]).includes(body.p_site));
      if (last === "account_site_ids") return json(body.p_keys.flatMap((k: string) => sitesOf(body.p_account, k)));
      if (last === "emit_event") { events.push(body); return json(1); }
      return json("ok");
    }
    if (last === "workspaces") { const w = { id: "wA", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "own", deleted_at: null }; return json(single ? w : [w]); }
    if (last === "accounts") { const a = { id: eq("id"), email: "x@x.t", locale: "ko" }; return json(single ? a : [a]); }
    if (last === "conversations") { res.setHeader("content-range", "0-0/0"); return json([]); }
    if (last === "widgets") {
      const isEq = !!u.searchParams.get("id")?.startsWith("eq."); const w = isEq ? widgets[eq("id")!] : null;
      const okWs = !!w && (!eq("workspace_id") || w.workspace_id === eq("workspace_id"));
      if (req.method === "PATCH") { if (!okWs) return json(null); Object.assign(w!, body); return json({ id: w!.id, key: w!.key }); }
      if (req.method === "POST") { const id = "33333333-3333-3333-3333-33333333333" + Object.keys(widgets).length; widgets[id] = { id, ...body }; return json(single ? { id } : [{ id }]); }
      if (req.method === "DELETE") { if (!okWs) return json(null); delete widgets[eq("id")!]; return json({ id: w!.id }); }
      if (isEq) return json(okWs ? (single ? w : [w]) : single ? null : []);
      const inIds = u.searchParams.get("id")?.startsWith("in.") ? u.searchParams.get("id")!.slice(4, -1).split(",") : null;
      return json(Object.values(widgets).filter((x) => x.workspace_id === (eq("workspace_id") ?? x.workspace_id) && (!inIds || inIds.includes(x.id as string))));
    }
    json(null);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { registerSites } = await import("../src/lib/mcp/sites");
type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
registerSites({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never);
const call = (acc: string, name: string, args: Record<string, unknown>, extra: string[] = []) => {
  const keys = new Set([...grants[acc].keys, ...extra]);
  return tools[name](args, { http: { authInfo: { extra: { tok: { tokenId: "t1", workspaceId: "wA", accountId: acc, keys } } } } });
};
const txt = (r: { content: { text: string }[] }) => r.content[0].text;

// 키 없음 거부
for (const [n, a] of Object.entries({ update_site_info: { site_id: S1, name: "z" }, set_site_agent_display: { site_id: S1, agent_source: "site" }, set_site_intro: { site_id: S1, intro_title: "t" }, set_site_faq: { site_id: S1, faq: [] }, set_site_app_visibility: { site_id: S1, show_in_app: true }, set_site_origins: { site_id: S1, allowed_origins: [] }, set_site_page: { site_id: S1, app_listed: true }, set_site_theme: { site_id: S1, theme: {} }, add_site: { key: "new-site", name: "N" }, delete_site: { site_id: S1, confirm_slug: "one" }, rotate_site_identity_secret: { site_id: S1 }, list_sites: {} }))
  assert.equal((await call("x", n, a)).isError, true, `${n}: 키 없음`);

// 허용: 범위 안 사이트
assert.equal((await call("m", "update_site_info", { site_id: S1, name: "신규 이름" })).isError, undefined);
assert.equal(widgets[S1].display_name, "신규 이름");
// 따르는 섹션(overrides 에 없음)에 쓰면 isError 와 오류 코드, 값 불변. 따로를 켜면 쓸 수 있다
const fr = await call("m", "set_site_faq", { site_id: S1, faq: [{ q: "q", a: "a" }] });
assert.equal(fr.isError, true); assert.match(txt(fr), /section_follows_workspace/); assert.equal(widgets[S1].faq, undefined, "거절하면 값 불변");
widgets[S1].overrides = ["responder", "locale", "hours", "privacy", "intro", "faq", "timing", "mail"];
assert.equal((await call("m", "set_site_faq", { site_id: S1, faq: [{ q: "q", a: "a" }] })).isError, undefined);
assert.equal((await call("m", "set_site_origins", { site_id: S1, allowed_origins: ["https://a.com", "bad"] })).isError, undefined);
assert.deepEqual(widgets[S1].allowed_origins, ["https://a.com"], "origin 검증은 콘솔과 같다");
assert.equal((await call("m", "set_site_theme", { site_id: S1, theme: { color: { primary: "#112233" } } })).isError, undefined, "site.design 허용");
assert.equal((await call("m", "set_site_theme", { site_id: S1, theme: { color: { primary: "red" } } })).isError, true, "테마 형식 검증");
assert.equal((await call("m", "set_site_intro", { site_id: S1, intro_title: "x".repeat(200) })).isError, true, "인트로 길이 검증");
assert.ok(events.some((e) => e.p_type === "widget.updated"), "widget.updated 이벤트");

for (const [n, a] of Object.entries({ set_site_agent_display: { site_id: S1, agent_display: "name" }, set_site_intro: { site_id: S1, intro_title: "안녕" }, set_site_app_visibility: { site_id: S1, show_in_app: false }, set_site_page: { site_id: S1, app_listed: true } }))
  assert.equal((await call("m", n, a)).isError, undefined, `${n}: 허용`);
assert.equal(widgets[S1].show_in_app, false);

// 범위 밖 사이트는 거부(m 은 S1 만), 다른 워크스페이스 사이트도 변경 불가
assert.match(txt(await call("m", "update_site_info", { site_id: S2, name: "q" })), /permission/);
assert.equal(widgets[S2].display_name, undefined);
assert.equal((await call("m", "update_site_info", { site_id: SB, name: "q" })).isError, true);
assert.equal(widgets[SB].display_name, undefined);
// site.design 키가 없는 토큰은 테마 거부
const noDesign = tools.set_site_theme({ site_id: S1, theme: {} }, { http: { authInfo: { extra: { tok: { tokenId: "t", workspaceId: "wA", accountId: "m", keys: new Set(["site.manage"]) } } } } });
assert.equal((await noDesign).isError, true, "site.design 없음");

// 사이트 추가: 선택 범위 그룹(m)은 거부, 모든 사이트 범위(a)는 허용
assert.equal((await call("m", "add_site", { key: "new-site", name: "N" })).isError, true);
assert.equal((await call("a", "add_site", { key: "new-site", name: "N" })).isError, undefined, "모든 사이트 범위는 추가 가능");
assert.equal((await call("a", "add_site", { key: "Bad Key!", name: "N" })).isError, true, "key 형식 검증");

// 목록: m 은 S1 만, 비밀 키는 없음
const list = JSON.parse(txt(await call("m", "list_sites", {})));
assert.deepEqual(list.map((w: { id: string }) => w.id), [S1]);
assert.equal(JSON.stringify(list).includes("old-secret"), false, "목록에 비밀 키 없음");

// 비밀 키 재발급: 새 값이 응답에만 나오고 audit 이 남는다
events.length = 0;
const rot = JSON.parse(txt(await call("m", "rotate_site_identity_secret", { site_id: S1 })));
assert.equal(typeof rot.identity_secret, "string"); assert.notEqual(rot.identity_secret, "old-secret");
const ev = events.find((e) => e.p_type === "widget.secret_rotated") as { p_actor: { id: string }; p_payload: Record<string, unknown> };
assert.equal(ev.p_actor.id, "m"); assert.equal(ev.p_payload.via, "mcp");
assert.equal(JSON.stringify(events).includes(rot.identity_secret), false, "이벤트에 비밀 키 없음");

// 삭제: confirm_slug 불일치 거부, 범위 밖 거부, 일치하면 삭제
assert.match(txt(await call("m", "delete_site", { site_id: S1, confirm_slug: "nope" })), /does not match/);
assert.ok(widgets[S1]);
assert.match(txt(await call("m", "delete_site", { site_id: S2, confirm_slug: "two" })), /permission/);
assert.ok(widgets[S2]);
assert.equal((await call("m", "delete_site", { site_id: S1, confirm_slug: "one" })).isError, undefined);
assert.equal(widgets[S1], undefined);

console.log("mcp-sites: ok");
srv.close();
