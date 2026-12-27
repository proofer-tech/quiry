// MCP 도구의 키, 사이트 범위, 고객 범위, 담당 범위 시험. 작은 가짜 PostgREST 서버(메모리)에 실제 도구 코드(src/lib/mcp)를 붙인다. DB 불필요.
// 실행: npx -y tsx scripts/test-mcp-scope.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createRequire } from "node:module";

// react-server 조건에서는 next/navigation 을 쓰는 도구 모듈이 깨지고, 조건 없이는 server-only 가 던진다: server-only 만 빈 모듈로 바꾼다
const req = createRequire(import.meta.url);
req.cache[req.resolve("server-only")] = { id: "server-only", filename: "server-only", loaded: true, exports: {}, children: [], paths: [] } as never;

const S1 = "11111111-1111-1111-1111-111111111111", S2 = "22222222-2222-2222-2222-222222222222";
const C1 = "c1111111-1111-1111-1111-111111111111", C2 = "c2222222-2222-2222-2222-222222222222", C3 = "c3333333-3333-3333-3333-333333333333";
const V4 = "a4444444-4444-4444-4444-444444444444", SS1 = "55555555-5555-5555-5555-555555555555";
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
  { id: V4, workspace_id: "wA", widget_id: S1, contact_id: C3, assignee_account_id: null, status: "open" },
  { id: VB, workspace_id: "wB", widget_id: S1, contact_id: C1, assignee_account_id: null, status: "open" },
];
const contacts = [{ id: C1, workspace_id: "wA", name: "가", merged_into: null }, { id: C2, workspace_id: "wA", name: "나", merged_into: null }, { id: C3, workspace_id: "wA", name: "다", merged_into: null }];
const RAW = "abc.def@example.com";
const idents = [{ contact_id: C1, workspace_id: "wA", kind: "email", value: RAW, verified_at: null }];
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
    const eq = (k: string) => { const v = u.searchParams.get(k); return v?.startsWith("eq.") ? v.slice(3) : null; };
    if (u.pathname.includes("/rpc/")) {
      if (last === "account_has_site_permission") return json(body.p_site !== null && sitesFor(body.p_account, body.p_keys).includes(body.p_site));
      if (last === "account_site_ids") return json(sitesFor(body.p_account, body.p_keys));
      if (last === "c_merge_candidates") return json([C1, C2].map((c) => ({ contact_id: c, name: "n", kind: "email", value: RAW, last_seen_at: null })));
      // 고객 목록: SQL 판정은 test-contacts-page 가 본다. 여기서는 TS 가 넘긴 범위, 검색어, 상태만 흉내 낸다
      if (last === "contacts_page") {
        const p = body.p;
        const ids = contacts.filter((c) => c.workspace_id === body.p_ws
          && (!p.contact_sites || convs.some((v) => v.contact_id === c.id && p.contact_sites.includes(v.widget_id)))
          && (!p.q || c.name.includes(p.q))
          && (!p.status.includes("closed") || convs.some((v) => v.contact_id === c.id && v.status === "closed"))).map((c) => c.id);
        return json({ total: ids.length, matched: ids.length, rows: ids.map((id) => ({ id, total: 0, open: 0, snoozed: 0, closed: 0, lastConvAt: null, waitingSince: null, firstSeen: null, sites: [], assignees: [] })) });
      }
      writes.push({ kind: last, body });
      return json(1);
    }
    // 첨부 저장소 목록은 비어 있다. 한 줄이라도 주면 삭제가 목록이 빌 때까지 되풀이해 끝나지 않는다
    if (u.pathname.startsWith("/storage/")) return json([]);
    if (req.method === "POST") { writes.push({ kind: last, body }); return json(single ? { id: "x" } : [{ id: "x" }]); }
    if (req.method === "PATCH" || req.method === "DELETE") {
      writes.push({ kind: `${req.method} ${last}`, body: { url: u.search } });
      // saved_searches 는 본인 것(account_id 필터가 u1)만 지워진다
      if (last === "saved_searches" && eq("account_id") !== "u1") return json([]);
      return json(single ? { id: "x" } : [{ id: "x" }]);
    }
    let rows: Record<string, unknown>[] = [];
    if (last === "contact_identities") rows = idents.filter((r) => !eq("workspace_id") || r.workspace_id === eq("workspace_id"));
    if (last === "workspaces") rows = [{ id: "wA", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "own", deleted_at: null }];
    if (last === "accounts") rows = [{ id: eq("id"), email: `${eq("id")}@x.t`, locale: "ko" }];
    if (last === "conversations") {
      const or = u.searchParams.get("or");
      rows = convs.filter((c) => (!eq("id") || c.id === eq("id")) && (!eq("workspace_id") || c.workspace_id === eq("workspace_id")) && (!eq("contact_id") || c.contact_id === eq("contact_id")) && visible(or?.replace(/^\(|\)$/g, "") ?? null, c)
        && (!u.searchParams.get("assignee_account_id")?.startsWith("eq.") || c.assignee_account_id === eq("assignee_account_id")) && (u.searchParams.get("assignee_account_id") !== "is.null" || c.assignee_account_id === null))
        .map((c) => ({ ...c, contact: { name: contacts.find((x) => x.id === c.contact_id)?.name } }));
    }
    // 고객과 사이트의 연결: 고객 범위(contactScope)가 읽는다. 문의 픽스처에서 만든다
    if (last === "contact_sites") rows = convs.filter((c) => c.workspace_id === eq("workspace_id") && (u.searchParams.get("widget_id")?.includes(c.widget_id) ?? true)).map((c) => ({ contact_id: c.contact_id, widget_id: c.widget_id }));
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
const { registerContactAdmin } = await import("../src/lib/mcp/contact-admin");
const { logProcessingMcp, auditMcp } = await import("../src/lib/mcp/guard");

type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
const fake = { registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never;
registerConversations(fake); registerContacts(fake); registerContactAdmin(fake);

const tok = (acc: string) => ({ tokenId: "t1", workspaceId: "wA", accountId: acc, keys: new Set(Object.keys(grants[acc])) });
const call = async (acc: string, name: string, args: Record<string, unknown>, extra: string[] = []) => {
  const t = tok(acc); extra.forEach((k) => t.keys.add(k));
  return tools[name](args, { http: { authInfo: { extra: { tok: t } } } });
};
const data = (r: { content: { text: string }[] }) => JSON.parse(r.content[0].text);
const LIST = { status: "all", unread_only: false, limit: 50 };

// list_conversations: 키 없음 거부, 허용은 사이트 범위 안만(다른 워크스페이스 제외)
assert.equal((await call("u3", "list_conversations", LIST)).isError, true, "키 없음");
assert.deepEqual(data(await call("u1", "list_conversations", LIST)).map((r: { id: string }) => r.id).sort(), [V1, V3, V4].sort(), "read.all: S1 의 문의만");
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
assert.equal((await call("u2", "reply", { id: V1, body: "hi", ai: false, attachments: [] })).isError, true, "reply 키 없음");
assert.equal((await call("u1", "reply", { id: V1, body: "hi", ai: false, attachments: [] })).isError, undefined, "reply 허용");
assert.equal(writes.filter((w) => w.kind === "cmd_operator_send").length, 1);
assert.match((await call("u1", "reply", { id: V2, body: "hi", ai: false, attachments: [] })).content[0].text, /Not found/, "범위 밖 문의");
assert.match((await call("u2", "reply", { id: V1, body: "hi", ai: false, attachments: [] }, ["conversation.reply"])).content[0].text, /permission/, "사이트에 reply 키 없음");
assert.equal((await call("u1", "set_status", { id: V1, status: "closed" })).isError, undefined, "status 허용");
assert.equal((await call("u3", "set_status", { id: V1, status: "closed" })).isError, true, "status 키 없음");
assert.equal((await call("u1", "assign", { id: V1 }, ["conversation.assign"])).isError, true, "assign 은 사이트 권한이 없으면 거부");
assert.equal((await call("u1", "add_note", { id: V1, body: "n", attachments: [] }, ["conversation.note"])).isError, true, "note 사이트 권한 없음");

// 고객: contact.read 없음 거부, 범위 안만 허용, 범위 밖 not_found, 검색에서 제외
assert.equal((await call("u3", "get_contact", { id: C1 })).isError, true, "contact.read 없음");
assert.equal(data(await call("u1", "get_contact", { id: C1 })).contact.id, C1, "범위 안 고객");
assert.match((await call("u1", "get_contact", { id: C2 })).content[0].text, /Customer not found/, "범위 밖 고객");
assert.deepEqual(data(await call("u1", "get_contact", { id: C1 })).conversations.map((c: { id: string }) => c.id).sort(), [V1, V3].sort(), "고객의 문의도 범위 안만");
const SC = { view: "all", sort: "seen", limit: 20, page: 1 }; // 도구를 직접 부르면 zod 기본값이 없다
assert.deepEqual(data(await call("u1", "search_contacts", { ...SC, query: "가나" })).contacts, [], "검색 이름 불일치");
assert.deepEqual(data(await call("u1", "search_contacts", { ...SC, query: "나다" })).contacts, [], "범위 밖 고객은 검색 제외");
assert.equal((await call("u3", "search_contacts", SC)).isError, true, "contact.read 없음");
const found = data(await call("u1", "search_contacts", SC));
assert.deepEqual(found.contacts.map((c: { id: string }) => c.id).sort(), [C1, C3].sort(), "범위 안 고객만(필터 없음)");
assert.equal(found.contacts.find((c: { id: string }) => c.id === C1).identities[0].value.includes("abc.def"), false, "pii 키 없으면 연락처 마스킹");
assert.equal(data(await call("u1", "search_contacts", SC, ["contact.pii.read"])).contacts.find((c: { id: string }) => c.id === C1).identities[0].value, RAW, "pii 키 있으면 원문");
assert.deepEqual(data(await call("u1", "search_contacts", { ...SC, status: ["closed"] })).contacts, [], "상태 필터: 닫힌 고객 없음");
assert.deepEqual(data(await call("u1", "search_contacts", { ...SC, status: ["open"], sort: "name" })).contacts.map((c: { id: string }) => c.id), [C1, C3], "상태 필터와 이름 정렬");

// update_contact: 키 없음 거부, 범위 밖 not_found, 허용이면 수정과 이벤트와 처리 기록(via mcp)
const has = (kind: string) => writes.filter((w) => w.kind === kind);
writes.length = 0;
assert.match((await call("u1", "update_contact", { id: C1, name: "x" })).content[0].text, /contact\.edit/, "contact.edit 없음");
assert.match((await call("u1", "update_contact", { id: C2, name: "x" }, ["contact.edit"])).content[0].text, /Customer not found/, "범위 밖 고객");
assert.equal(writes.length, 0, "거부된 수정은 아무것도 쓰지 않는다");
assert.equal((await call("u1", "update_contact", { id: C1, name: "새이름", memo: null }, ["contact.edit"])).isError, undefined, "수정 허용");
assert.equal(has("PATCH contacts").length, 1); assert.equal(has("emit_event").length, 1);
assert.equal((has("processing_log")[0].body as { action: string; meta: { via: string } }).action, "contact.edit");
assert.equal((await call("u1", "update_contact", { id: C1 }, ["contact.edit"])).isError, true, "바꿀 항목 없음");

// list_merge_candidates: contact.merge 필요, 범위 밖 후보는 빠지고 연락처는 마스킹
assert.equal((await call("u1", "list_merge_candidates", { id: C1 })).isError, true, "contact.merge 없음");
const cand = data(await call("u1", "list_merge_candidates", { id: C1 }, ["contact.merge"]));
assert.deepEqual(cand.map((r: { contact_id: string }) => r.contact_id), [C1], "범위 밖 후보 제외");
assert.equal(cand[0].value.includes("abc.def"), false, "후보 연락처 마스킹");

// merge_contacts: confirm 없으면 미리보기만, 있으면 합치고 처리 기록
writes.length = 0;
assert.equal((await call("u1", "merge_contacts", { from: C1, into: C3, confirm: true })).isError, true, "contact.merge 없음");
assert.match((await call("u1", "merge_contacts", { from: C1, into: C2, confirm: true }, ["contact.merge"])).content[0].text, /Customer not found/, "범위 밖 고객");
assert.equal(data(await call("u1", "merge_contacts", { from: C1, into: C3, confirm: false }, ["contact.merge"])).confirm_required, true, "미리보기");
assert.equal(writes.length, 0, "미리보기는 쓰지 않는다");
assert.equal(data(await call("u1", "merge_contacts", { from: C1, into: C3, confirm: true }, ["contact.merge"])).ok, true, "병합");
assert.equal(has("cmd_merge_contacts").length, 1);
assert.equal((has("processing_log")[0].body as { action: string }).action, "contact.merge");

// delete_contact: confirm 없으면 영향 범위만, 있으면 지우고 deletion_log 와 처리 기록
writes.length = 0;
assert.equal((await call("u1", "delete_contact", { id: C1, confirm: true })).isError, true, "contact.delete 없음");
assert.match((await call("u1", "delete_contact", { id: C2, confirm: true }, ["contact.delete"])).content[0].text, /Customer not found/, "범위 밖 고객");
assert.equal(data(await call("u1", "delete_contact", { id: C1, confirm: false }, ["contact.delete"])).confirm_required, true, "미리보기");
assert.equal(writes.length, 0, "미리보기는 지우지 않는다");
assert.equal(data(await call("u1", "delete_contact", { id: C1, confirm: true }, ["contact.delete"])).ok, true, "삭제");
assert.equal(has("deletion_log").length, 1);
assert.equal((has("processing_log")[0].body as { action: string }).action, "contact.delete");

// 저장된 검색: contact.read 필요, 내 것만 만들고 지운다
writes.length = 0;
assert.equal((await call("u3", "save_search", { name: "n", ...SC })).isError, true, "contact.read 없음");
assert.equal((await call("u1", "save_search", { name: "열린 고객", ...SC, status: ["open"], sort: "name" })).isError, undefined, "저장");
const ss = has("saved_searches")[0].body as { account_id: string; query: string };
assert.equal(ss.account_id, "u1"); assert.equal(ss.query, "st=open&sort=name", "콘솔 주소 파라미터 이름");
assert.equal((await call("u3", "delete_search", { id: SS1 })).isError, true, "delete_search 키 없음");
assert.equal(data(await call("u1", "delete_search", { id: SS1 })).ok, true, "내 검색 삭제");
assert.match((await call("u2", "delete_search", { id: SS1 }, ["contact.read"])).content[0].text, /Not found/, "남의 검색은 not_found");

// 필터와 검색, 읽음 처리
const F = { ...LIST, assigned_to_me: false, unassigned: false };
assert.deepEqual(data(await call("u1", "list_conversations", { ...F, assigned_to_me: true })), [], "u1 담당 없음");
assert.deepEqual(data(await call("u1", "list_conversations", { ...F, unassigned: true })).map((r: { id: string }) => r.id).sort(), [V3, V4].sort(), "미배정");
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
