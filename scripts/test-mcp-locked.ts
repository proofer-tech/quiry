// 잠긴 워크스페이스 토큰: 내보내기 도구만 되고 나머지는 workspace_locked 로 거절된다.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-locked.ts
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
let locked: string | null = "2026-12-01T00:00:00Z";
let over: string | null = null; // 연락처 1,000명 초과 잠금(workspaces.contact_locked_at)
globalThis.fetch = (async (u: string | URL | Request) => {
  const url = String(u);
  const body = url.includes("/workspaces") ? { id: "w", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "u", deleted_at: null, locked_at: locked, contact_locked_at: over } : { id: "u", email: "a@b.c", name: null, avatar_url: null, avatar_animal: null, avatar_color: null, locale: "ko" };
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const { guardLocked } = await import("../src/lib/mcp/guard");
const tools = new Map<string, (...a: unknown[]) => Promise<unknown>>();
const server = { registerTool: (n: string, _c: unknown, cb: (...a: unknown[]) => Promise<unknown>) => { tools.set(n, cb); } };
guardLocked(server as never);
for (const n of ["export_workspace", "export_contacts_csv", "delete_contact", "list_conversations"]) server.registerTool(n, {}, async () => "ran");
const call = (n: string) => tools.get(n)!({}, { http: { authInfo: { extra: { tok: { tokenId: "t", workspaceId: "w", accountId: "u", keys: new Set() } } } } });
assert.equal(await call("export_workspace"), "ran");
assert.equal(await call("export_contacts_csv"), "ran");
const r = await call("list_conversations") as { isError: boolean; content: { text: string }[] };
assert.equal(r.isError, true); assert.match(r.content[0].text, /workspace_locked/);
locked = null; // 풀린 워크스페이스는 그대로 통과(토큰마다 새로 읽는다)
assert.equal(await call("list_conversations"), "ran");
// 연락처 1,000명 초과: 같은 방식으로 막히고, 내보내기와 연락처 지우기만 된다
over = "2026-12-13T00:00:00Z";
assert.equal(await call("export_workspace"), "ran");
assert.equal(await call("delete_contact"), "ran");
const r2 = await call("list_conversations") as { isError: boolean; content: { text: string }[] };
assert.equal(r2.isError, true); assert.match(r2.content[0].text, /workspace_locked/);
// 동의 도구: 연락처 초과 잠금(over)에서도 열리고, 진짜 잠금(locked)에서만 workspace_locked 로 막힌다
const { registerConsent } = await import("../src/lib/mcp/consent");
const ctools = new Map<string, (...a: unknown[]) => Promise<unknown>>();
const cserver = { registerTool: (n: string, _c: unknown, cb: (...a: unknown[]) => Promise<unknown>) => { ctools.set(n, cb); } };
guardLocked(cserver as never);
registerConsent(cserver as never);
const ccall = (n: string, a: unknown) => ctools.get(n)!(a, { http: { authInfo: { extra: { tok: { tokenId: "t", workspaceId: "w", accountId: "u", keys: new Set(["contact.read", "contact.edit"]) } } } } }) as Promise<{ isError: boolean; content: { text: string }[] }>;
const UU = "11111111-1111-1111-1111-111111111111";
locked = null; over = "2026-12-13T00:00:00Z";
for (const [n, a] of [["get_consent_status", { contact_id: UU }], ["record_consent", { entries: [{ contact_id: UU, item: "marketing_email", action: "withdraw" }] }]] as const) {
  const ok = await ccall(n, a); // 잠금에 막히지 않고 고객 조회까지 간다(가짜 DB 에는 고객이 없다)
  assert.doesNotMatch(JSON.stringify(ok), /workspace_locked|locked/i, n);
}
locked = "2026-12-01T00:00:00Z";
for (const n of ["get_consent_status", "record_consent"]) assert.match(JSON.stringify(await ccall(n, n === "record_consent" ? { entries: [{ contact_id: UU, item: "x", action: "grant" }] } : { contact_id: UU })), /workspace_locked/i, n);
console.log("ok");
