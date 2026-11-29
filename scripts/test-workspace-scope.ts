// 워크스페이스 범위 시험: 다른 워크스페이스의 고객, 대화, 링크 토큰에 닿는 요청이 막히는지 본다.
// 작은 가짜 PostgREST 서버(메모리 표)에 실제 코드(widget.ts, console-data.ts, linkkey.ts)를 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-workspace-scope.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const TOKEN = "tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const exp = new Date(Date.now() + 86400_000).toISOString();
const tables: Record<string, Record<string, unknown>[]> = {
  conversations: [
    { id: "cA", workspace_id: "wA", contact_id: "pA", status: "open", assignee_account_id: null, last_message_at: exp },
    { id: "cB", workspace_id: "wB", contact_id: "pB", status: "open", assignee_account_id: null, last_message_at: exp },
  ],
  contacts: [{ id: "pA", workspace_id: "wA", name: "A" }, { id: "pB", workspace_id: "wB", name: "B" }],
  contact_identities: [
    { contact_id: "pA", workspace_id: "wA", kind: "email", value: "a@x.co" }, { contact_id: "pB", workspace_id: "wB", kind: "email", value: "b@x.co" },
  ],
  messages: [], devices: [], accounts: [],
  link_tokens: [{ token_hash: sha(TOKEN), workspace_id: "wA", conversation_id: "cA", contact_id: "pA", kind: "email", value: "a@x.co", created_at: new Date().toISOString(), expires_at: exp }],
};
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x");
  const table = u.pathname.split("/").pop()!;
  let rows = tables[table] ?? [];
  for (const [k, v] of u.searchParams) {
    if (v.startsWith("eq.")) rows = rows.filter((r) => String(r[k]) === v.slice(3));
    else if (v.startsWith("in.(")) { const set = v.slice(4, -1).split(","); rows = rows.filter((r) => set.includes(String(r[k]))); }
    else if (v.startsWith("is.null")) rows = rows.filter((r) => r[k] == null);
  }
  const one = /pgrst\.object/.test(String(req.headers.accept));
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(one ? rows[0] ?? null : rows));
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
process.env.QUIRY_LINK_SECRET = "test-secret";

const { myConversation, openByLinkKey } = await import("../src/lib/widget");
const { contactDetail, listConversations } = await import("../src/lib/console-data");
const visitor = (ws: string, contact: string) => ({ workspace: { id: ws, settings: {}, theme: {}, name: "n" }, widget: { theme_override: {} }, deviceId: "d", contactId: contact }) as never;

// 위젯: 다른 고객의 대화는 404(같은 워크스페이스여도)
await assert.rejects(myConversation(visitor("wA", "pA"), "cB"), /conversation_not_found/, "다른 워크스페이스 대화");
await assert.rejects(myConversation(visitor("wB", "pB"), "cA"), /conversation_not_found/, "다른 고객 대화");
assert.equal((await myConversation(visitor("wA", "pA"), "cA")).conversation.id, "cA", "자기 대화는 열림");

// 링크 토큰: 다른 워크스페이스 방문자, 다른 대화, 위조 토큰은 모두 invalid
assert.equal((await openByLinkKey(visitor("wB", "pB"), "cA", TOKEN)).status, "invalid", "다른 워크스페이스에서 토큰");
assert.equal((await openByLinkKey(visitor("wA", "pA"), "cB", TOKEN)).status, "invalid", "다른 대화에 토큰");
assert.equal((await openByLinkKey(visitor("wA", "pA"), "cA", "zzzzzzzzzzzzzzzzzzzzzzzzzzzz")).status, "invalid", "없는 토큰");
assert.equal((await openByLinkKey(visitor("wA", "pA"), "cA", TOKEN)).status, "opened", "맞는 토큰");

// 콘솔: 워크스페이스 A 멤버가 B 의 고객과 대화 목록을 못 본다
const ctx = { account: { id: "acc" }, locale: "ko", workspace: { id: "wA" }, permissions: new Set(["contact.read", "conversation.read.all"]), isOwner: false, can: (k: string) => ["contact.read", "conversation.read.all"].includes(k) } as never;
assert.equal(await contactDetail(ctx, "pB"), null, "다른 워크스페이스 고객");
const list = await listConversations(ctx, { filter: "all", status: "open" });
assert.ok(list.every((c) => (c as { id: string }).id !== "cB"), "다른 워크스페이스 대화 목록");
console.log("workspace-scope ok");
srv.close();
