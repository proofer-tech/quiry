// MCP 토큰, 프로필, 탈퇴 도구 시험. DB 는 fetch 를 가로채 흉내 낸다. 실행: npx -y tsx --conditions=react-server scripts/test-mcp-account.mjs
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://stub.invalid"; process.env.SUPABASE_SECRET_KEY = "x";
const calls = [];
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url)); calls.push(`${init?.method ?? "GET"} ${u.pathname}`);
  const t = u.pathname.split("/").pop();
  const h = init?.headers; const acc = h?.get ? h.get("accept") : h?.Accept ?? h?.accept;
  const one = String(acc ?? "").includes("vnd.pgrst.object");
  const row = t === "accounts" ? { id: "a", email: "Me@Example.com", name: "n", locale: "ko", avatar_url: null } : t === "workspaces" ? { id: "w", slug: "s", name: "w", settings: {}, owner_account_id: "a" } : null;
  return new Response(JSON.stringify(one ? row : row ? [row] : []), { status: one && !row ? 406 : 200, headers: { "content-type": "application/json" } });
};
const { registerAccount, checkMintKeys } = await import("../src/lib/mcp/account.ts");

// 발급 키 규칙
const held = { keys: new Set(["api_token.manage", "contact.read", "audit.read", "workspace.delete"]) };
assert.equal(checkMintKeys(held, ["contact.read"]), null);
assert.match(checkMintKeys(held, ["api_token.manage"]).content[0].text, /cannot be granted/);
assert.match(checkMintKeys(held, ["workspace.delete"]).content[0].text, /cannot be granted/);
assert.match(checkMintKeys(held, ["conversation.reply"]).content[0].text, /does not hold/);
assert.ok(checkMintKeys(held, []).isError);

const tools = {};
registerAccount({ registerTool: (n, _d, h) => { tools[n] = h; } });
const TOK = "00000000-0000-4000-8000-0000000000aa", OTHER = "00000000-0000-4000-8000-0000000000bb";
const ctx = (keys) => ({ http: { authInfo: { extra: { tok: { tokenId: TOK, workspaceId: "w", accountId: "a", keys: new Set(keys) } } } } });
const isDenied = (r) => r?.isError && /permission/.test(r.content[0].text);
const M = "api_token.manage", S = "notification.subscribe.self";
const sub = { endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } };
const cases = [
  ["list_api_tokens", {}, M], ["create_api_token", { name: "n", permission_keys: ["contact.read"] }, M], ["revoke_api_token", { id: OTHER }, M],
  ["list_oauth_clients", {}, M], ["create_oauth_client", { name: "n", with_secret: false }, M], ["revoke_oauth_client", { client_id: OTHER }, M],
  ["list_connected_apps", {}, M], ["revoke_connected_app", { id: OTHER }, M],
  ["subscribe_web_push", { subscription: sub }, S], ["unsubscribe_web_push", { endpoint: sub.endpoint }, S],
];
for (const [n, a, key] of cases) {
  assert.ok(isDenied(await tools[n](a, ctx(key === M ? [S] : [M]))), n + " denied");
  assert.ok(!isDenied(await tools[n](a, ctx([key, "contact.read"])).catch((e) => e)), n + " allowed");
}
// 권한 초과, 금지 키 발급 거부는 DB 쓰기 전에 끝난다
calls.length = 0;
assert.ok((await tools.create_api_token({ name: "n", permission_keys: ["conversation.reply"] }, ctx([M, "contact.read"]))).isError);
assert.ok((await tools.create_api_token({ name: "n", permission_keys: [M] }, ctx([M]))).isError);
assert.ok((await tools.create_api_token({ name: "n", permission_keys: ["workspace.delete"] }, ctx([M, "workspace.delete"]))).isError);
assert.ok(!calls.some((c) => c.startsWith("POST")), "거부된 발급은 insert 하지 않는다");
// 자기 폐기 거부(토큰, 연결된 앱)
for (const [n, a] of [["revoke_api_token", { id: TOK }], ["revoke_connected_app", { id: TOK }]]) {
  calls.length = 0;
  const r = await tools[n](a, ctx([M]));
  assert.ok(r.isError && /cannot revoke itself/.test(r.content[0].text) && calls.length === 0, n + " self");
}
// 탈퇴: 이메일이 다르면 아무것도 지우지 않는다. 대소문자와 공백은 무시
calls.length = 0;
const r1 = await tools.delete_my_account({ confirm_email: "other@example.com" }, ctx([]));
assert.ok(r1.isError && /does not match/.test(r1.content[0].text));
assert.ok(!calls.some((c) => c.startsWith("DELETE") || c.startsWith("PATCH")), "불일치는 쓰기 없음");
const r2 = await tools.delete_my_account({ confirm_email: " me@example.COM " }, ctx([])).catch((e) => e);
assert.ok(!(r2?.isError && /does not match/.test(r2.content?.[0]?.text)), "일치하면 확인 단계를 지난다");
console.log("ok", cases.length, "tools + 규칙");
