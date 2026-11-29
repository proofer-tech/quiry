// MCP 도구의 키, 사이트 범위, 고객 범위, 담당 범위 시험. 작은 가짜 PostgREST 서버(메모리)에 실제 도구 코드(src/lib/mcp)를 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-scope.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const S1 = "11111111-1111-1111-1111-111111111111", S2 = "22222222-2222-2222-2222-222222222222";
const C1 = "c1111111-1111-1111-1111-111111111111", C2 = "c2222222-2222-2222-2222-222222222222";
const V1 = "a1111111-1111-1111-1111-111111111111", V2 = "a2222222-2222-2222-2222-222222222222", V3 = "a3333333-3333-3333-3333-333333333333", VB = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
// 계정별 키: 값은 그 키가 적용되는 사이트(사이트 범위 그룹)
const grants: Record<string, Record<string, string[]>> = {
  u1: { "conversation.read.all": [S1], "conversation.reply": [S1], "conversation.status": [S1], "contact.read": [S1] },
  u2: { "conversation.read.assigned": [S1] },
  u3: {},
};
const convs = [
  { id: V1, workspace_id: "wA", widget_id: S1, contact_id: C1, assignee_account_id: "u2", status: "open" },
  { id: V2, workspace_id: "wA", widget_id: S2, contact_id: C2, assignee_account_id: "u2", status: "open" },
  { id: V3, workspace_id: "wA", widget_id: S1, contact_id: C1, assignee_account_id: null, status: "open" },
  { id: VB, workspace_id: "wB", widget_id: S1, contact_id: C1, assignee_account_id: null, status: "open" },
];
const contacts = [{ id: C1, workspace_id: "wA", name: "가", merged_into: null }, { id: C2, workspace_id: "wA", name: "나", merged_into: null }];
const writes: { kind: string; body: unknown }[] = [];

const sitesFor = (acc: string, keys: string[]) => [...new Set(keys.flatMap((k) => grants[acc]?.[k] ?? []))];
// convScope 가 만든 or 필터를 풀어 본다: 앞쪽은 보기 전체 권한 절, and(...) 는 담당 절
function visible(or: string | null, row: typeof convs[number]) {
  if (!or) return true;
  const m = or.match(/and\(assignee_account_id\.eq\.([\w-]+),or\((.*)\)\)$/);
  const hit = (part: string) => (part.match(/widget_id\.in\.\(([^)]*)\)/)?.[1].split(",").includes(row.widget_id) ?? false) || (part.includes("widget_id.is.null") && row.widget_id === null);
  if (or === "id.is.null") return false;
  const all = m ? or.slice(0, m.index).replace(/,$/, "") : or;
  return (all !== "" && hit(all)) || (!!m && row.assignee_account_id === m[1] && hit(m[2]));
}
const srv = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x");
    const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop()!;
    const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    const eq = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "") ?? null;
    if (u.pathname.includes("/rpc/")) {
      if (last === "account_has_site_permission") return json(body.p_site !== null && sitesFor(body.p_account, body.p_keys).includes(body.p_site));
      if (last === "account_site_ids") return json(sitesFor(body.p_account, body.p_keys));
      writes.push({ kind: last, body });
      return json(1);
    }
    if (req.method === "POST") { writes.push({ kind: last, body }); return json(single ? { id: "x" } : [{ id: "x" }]); }
    let rows: Record<string, unknown>[] = [];
    if (last === "workspaces") rows = [{ id: "wA", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "own", deleted_at: null }];
    if (last === "accounts") rows = [{ id: eq("id"), email: `${eq("id")}@x.t`, locale: "ko" }];
    if (last === "conversations") {
      const or = u.searchParams.get("or");
      rows = convs.filter((c) => (!eq("id") || c.id === eq("id")) && (!eq("workspace_id") || c.workspace_id === eq("workspace_id")) && (!eq("contact_id") || c.contact_id === eq("contact_id")) && visible(or?.replace(/^\(|\)$/g, "") ?? null, c)
        && (!u.searchParams.get("assignee_account_id")?.startsWith("eq.") || c.assignee_account_id === eq("assignee_account_id")) && (u.searchParams.get("assignee_account_id") !== "is.null" || c.assignee_account_id === null))
        .map((c) => ({ ...c, contact: { name: contacts.find((x) => x.id === c.contact_id)?.name } }));
      if (u.searchParams.get("select") === "contact_id") rows = convs.filter((c) => c.workspace_id === eq("workspace_id") && (u.searchParams.get("widget_id")?.includes(c.widget_id) ?? false));
    }
    if (last === "contacts") rows = contacts.filter((c) => (!eq("id") || c.id === eq("id")) && (!eq("workspace_id") || c.workspace_id === eq("workspace_id")) && (!u.searchParams.get("id")?.startsWith("in.") || u.searchParams.get("id")!.includes(c.id)) && (!u.searchParams.get("name") || c.name.includes(u.searchParams.get("name")!.replace(/[^가-힣]/g, ""))));
    if (single) return json(rows[0] ?? null);
    json(rows);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { registerConversations } = await import("../src/lib/mcp/conversations");
const { registerContacts } = await import("../src/lib/mcp/contacts");
const { logProcessingMcp, auditMcp } = await import("../src/lib/mcp/guard");

type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
const fake = { registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never;
registerConversations(fake); registerContacts(fake);

const tok = (acc: string) => ({ tokenId: "t1", workspaceId: "wA", accountId: acc, keys: new Set(Object.keys(grants[acc])) });
const call = async (acc: string, name: string, args: Record<string, unknown>, extra: string[] = []) => {
  const t = tok(acc); extra.forEach((k) => t.keys.add(k));
  return tools[name](args, { http: { authInfo: { extra: { tok: t } } } });
};
const data = (r: { content: { text: string }[] }) => JSON.parse(r.content[0].text);
const LIST = { status: "all", unread_only: false, limit: 50 };

// list_conversations: 키 없음 거부, 허용은 사이트 범위 안만(다른 워크스페이스 제외)
assert.equal((await call("u3", "list_conversations", LIST)).isError, true, "키 없음");
assert.deepEqual(data(await call("u1", "list_conversations", LIST)).map((r: { id: string }) => r.id).sort(), [V1, V3].sort(), "read.all: S1 의 문의만");
// read.assigned 만 있으면 내 담당(S1 사이트)만
assert.deepEqual(data(await call("u2", "list_conversations", LIST)).map((r: { id: string }) => r.id), [V1], "read.assigned: 내 담당만");

// get_conversation: 범위 안 허용, 범위 밖 사이트, 남의 담당, 다른 워크스페이스는 모두 not_found
assert.equal((await call("u3", "get_conversation", { id: V1, mark_read: false })).isError, true, "키 없음");
assert.equal(data(await call("u1", "get_conversation", { id: V1, mark_read: false })).conversation.id, V1);
for (const id of [V2, VB]) assert.match((await call("u1", "get_conversation", { id, mark_read: false })).content[0].text, /Not found/, "범위 밖 " + id);
assert.equal(data(await call("u2", "get_conversation", { id: V1, mark_read: false })).conversation.id, V1, "내 담당");
assert.match((await call("u2", "get_conversation", { id: V3, mark_read: false })).content[0].text, /Not found/, "담당 아님");

// reply: 키 없음 거부, 범위 안 허용, 범위 밖 not_found, 쓰기 키 없는 계정(u2 에 reply 를 토큰만 줘도 그룹 범위에 없으면 거부)
writes.length = 0;
assert.equal((await call("u2", "reply", { id: V1, body: "hi" })).isError, true, "reply 키 없음");
assert.equal((await call("u1", "reply", { id: V1, body: "hi" })).isError, undefined, "reply 허용");
assert.equal(writes.filter((w) => w.kind === "cmd_operator_send").length, 1);
assert.match((await call("u1", "reply", { id: V2, body: "hi" })).content[0].text, /Not found/, "범위 밖 문의");
assert.match((await call("u2", "reply", { id: V1, body: "hi" }, ["conversation.reply"])).content[0].text, /permission/, "사이트에 reply 키 없음");
assert.equal((await call("u1", "set_status", { id: V1, status: "closed" })).isError, undefined, "status 허용");
assert.equal((await call("u3", "set_status", { id: V1, status: "closed" })).isError, true, "status 키 없음");
assert.equal((await call("u1", "assign", { id: V1 }, ["conversation.assign"])).isError, true, "assign 은 사이트 권한이 없으면 거부");
assert.equal((await call("u1", "add_note", { id: V1, body: "n" }, ["conversation.note"])).isError, true, "note 사이트 권한 없음");

// 고객: contact.read 없음 거부, 범위 안만 허용, 범위 밖 not_found, 검색에서 제외
assert.equal((await call("u3", "get_contact", { id: C1 })).isError, true, "contact.read 없음");
assert.equal(data(await call("u1", "get_contact", { id: C1 })).contact.id, C1, "범위 안 고객");
assert.match((await call("u1", "get_contact", { id: C2 })).content[0].text, /Customer not found/, "범위 밖 고객");
assert.deepEqual(data(await call("u1", "get_contact", { id: C1 })).conversations.map((c: { id: string }) => c.id).sort(), [V1, V3].sort(), "고객의 문의도 범위 안만");
assert.deepEqual(data(await call("u1", "search_contacts", { query: "가나", limit: 20 })), [], "검색 이름 불일치");
assert.deepEqual(data(await call("u1", "search_contacts", { query: "나다", limit: 20 })), [], "범위 밖 고객은 검색 제외");

// 필터와 검색, 읽음 처리
const F = { ...LIST, assigned_to_me: false, unassigned: false };
assert.deepEqual(data(await call("u1", "list_conversations", { ...F, assigned_to_me: true })), [], "u1 담당 없음");
assert.deepEqual(data(await call("u1", "list_conversations", { ...F, unassigned: true })).map((r: { id: string }) => r.id), [V3], "미배정");
assert.deepEqual(data(await call("u2", "list_conversations", { ...F, assigned_to_me: true })).map((r: { id: string }) => r.id), [V1], "내 담당");
assert.deepEqual(data(await call("u1", "list_conversations", { ...F, q: "ZZZ" })), [], "q 불일치");
assert.equal(data(await call("u1", "list_conversations", { ...F, q: "가" })).length, 2, "q 이름 일치(대상: C1 문의 두 건)");
assert.equal((await call("u3", "mark_conversation_read", { id: V1 })).isError, true, "읽음 키 없음");
writes.length = 0;
assert.equal((await call("u1", "mark_conversation_read", { id: V1 })).isError, undefined, "읽음 허용");
assert.equal(writes.filter((w) => w.kind === "cmd_operator_read").length, 1);
for (const id of [V2, VB]) assert.match((await call("u1", "mark_conversation_read", { id })).content[0].text, /Not found/, "읽음 범위 밖");
assert.match((await call("u2", "mark_conversation_read", { id: V3 })).content[0].text, /Not found/, "읽음: 담당 아님");

// 처리 기록 도우미: 행위자는 토큰 소유 계정, meta 로 mcp 구분
writes.length = 0;
await logProcessingMcp(tok("u1"), "contact.edit", { type: "contact", id: C1 }, { fields: ["name"] });
await auditMcp(tok("u1"), "contact.edited", "contact", C1);
const pl = writes.find((w) => w.kind === "processing_log")!.body as Record<string, unknown>;
assert.equal(pl.account_id, "u1"); assert.equal((pl.meta as Record<string, unknown>).via, "mcp");
const ev = writes.find((w) => w.kind === "emit_event")!.body as { p_actor: { id: string }; p_payload: Record<string, unknown> };
assert.equal(ev.p_actor.id, "u1"); assert.equal(ev.p_payload.via, "mcp");

console.log("mcp-scope: ok");
srv.close();
