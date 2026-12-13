// MCP 워크스페이스 설정, 멤버, 그룹 도구 시험: 키별 거부와 허용, 권한 상승 방지 세 규칙, audit 기록. 메모리 가짜 PostgREST 서버에 실제 도구 코드를 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-settings.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const W = "wA", OWNER = "own", ME = "me", BOB = "bob";
const G_LOW = "a1111111-1111-1111-1111-111111111111", G_HIGH = "a2222222-2222-2222-2222-222222222222", G_OTHER = "a3333333-3333-3333-3333-333333333333", G_MINE = "a4444444-4444-4444-4444-444444444444";
const INV = "b1111111-1111-1111-1111-111111111111", INV_OTHER = "b2222222-2222-2222-2222-222222222222";
const SITE = "c1111111-1111-1111-1111-111111111111";
const U = (n: number) => `d000000${n}-0000-0000-0000-000000000000`;
type Row = Record<string, unknown>;
let db: Record<string, Row[]>;
const writes: { kind: string; body: Row }[] = [];
const reset = () => {
  writes.length = 0;
  db = {
    workspaces: [{ id: W, slug: "acme", name: "Acme", theme: {}, settings: {}, owner_account_id: OWNER, deleted_at: null }],
    accounts: [{ id: ME, email: "me@x.t", name: "Me", locale: "ko" }],
    memberships: [{ workspace_id: W, account_id: OWNER, status: "active" }, { workspace_id: W, account_id: ME, status: "active" }, { workspace_id: W, account_id: BOB, status: "active" }],
    permission_groups: [
      { id: G_LOW, workspace_id: W, name: "low", site_scope: "all" }, { id: G_HIGH, workspace_id: W, name: "high", site_scope: "all" },
      { id: G_MINE, workspace_id: W, name: "mine", site_scope: "selected" }, { id: G_OTHER, workspace_id: "wB", name: "other", site_scope: "all" },
    ],
    permission_group_items: [
      { group_id: G_LOW, permission_key: "contact.read" }, { group_id: G_HIGH, permission_key: "workspace.delete" }, { group_id: G_HIGH, permission_key: "contact.read" },
      { group_id: G_MINE, permission_key: "contact.read" }, { group_id: G_OTHER, permission_key: "contact.read" },
    ],
    membership_groups: [{ workspace_id: W, account_id: ME, group_id: G_MINE }],
    permission_group_sites: [{ group_id: G_MINE, widget_id: SITE, workspace_id: W }],
    permissions: ["contact.read", "workspace.delete", "member.read", "conversation.read.all"].map((key) => ({ key })),
    widgets: [{ id: SITE, workspace_id: W }],
    invitations: [{ id: INV, workspace_id: W, email: "a@x.t" }, { id: INV_OTHER, workspace_id: "wB", email: "b@x.t" }],
  };
};
reset();

const srv = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x");
    const body = raw ? JSON.parse(raw) : {};
    const table = u.pathname.split("/").pop()!;
    const single = (req.headers.accept ?? "").includes("object");
    const send = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/rpc/")) { writes.push({ kind: table, body }); return send(1); }
    const rows = db[table] ?? [];
    const match = (r: Row) => {
      for (const [k, v] of u.searchParams) {
        if (["select", "order", "limit"].includes(k)) continue;
        if (k === "permission_groups.workspace_id") { const g = db.permission_groups.find((x) => x.id === r.group_id); if (!g || g.workspace_id !== v.replace("eq.", "")) return false; continue; }
        if (v.startsWith("eq.") && String(r[k]) !== v.slice(3)) return false;
        if (v.startsWith("in.") && !v.slice(4, -1).split(",").includes(String(r[k]))) return false;
      }
      return true;
    };
    const out = (list: Row[]) => (single ? (list.length === 1 ? send(list[0]) : (res.statusCode = 406, send({ code: "PGRST116", message: "no row" }))) : send(list));
    if (req.method === "POST") {
      const items = (Array.isArray(body) ? body : [body]).map((r: Row) => ({ id: `n${Math.random().toString(16).slice(2, 10)}-0000-0000-0000-000000000000`, ...r }));
      if (table === "permission_groups" && rows.some((g) => g.workspace_id === items[0].workspace_id && g.name === items[0].name)) { res.statusCode = 409; return send({ code: "23505", message: "dup" }); }
      rows.push(...items); writes.push({ kind: `insert:${table}`, body: items[0] });
      return out(items);
    }
    if (req.method === "PATCH") { const hit = rows.filter(match); hit.forEach((r) => Object.assign(r, body)); writes.push({ kind: `update:${table}`, body }); return out(hit); }
    if (req.method === "DELETE") { const hit = rows.filter(match); db[table] = rows.filter((r) => !hit.includes(r)); writes.push({ kind: `delete:${table}`, body: {} }); return out(hit); }
    const list = rows.filter(match);
    if (single) return list.length ? send(list[0]) : send(null);
    send(list);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
process.env.RESEND_API_KEY = "x";
const realFetch = globalThis.fetch;
let mails = 0;
const { PROVIDERS } = await import("../src/lib/send-data");
PROVIDERS.ses = async () => { mails++; return { id: "x" }; }; // 시스템 메일은 SES 로 나간다
globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => realFetch(i, init)) as typeof fetch;

const { registerWorkspaceSettings } = await import("../src/lib/mcp/workspace-settings");
type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
registerWorkspaceSettings({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never);
// ME 는 토큰 키를 직접 정한다. 도구 입력의 기본값(zod default)은 서버가 채우니 여기서는 필요한 값만 넘긴다.
const call = (keys: string[], name: string, args: Record<string, unknown>) =>
  tools[name](args, { http: { authInfo: { extra: { tok: { tokenId: "t1", workspaceId: W, accountId: ME, keys: new Set(keys) } } } } });
const denied = (r: { isError?: boolean; content: { text: string }[] }, re = /permission|Can't|must|owner|Not found/) => r.isError === true && re.test(r.content[0].text);
const events = (type: string) => writes.filter((w) => w.kind === "emit_event" && w.body.p_type === type);
const permLogs = () => writes.filter((w) => w.kind === "insert:processing_log");

// 도구마다: 키 없음 거부, 키 있음 허용
const cases: [string, string, Record<string, unknown>, Record<string, unknown>][] = [
  ["workspace.settings", "update_workspace", { name: "New" }, {}],
  ["workspace.settings", "set_workspace_logo", { remove: true }, {}],
  ["workspace.delete", "delete_workspace", { confirm_slug: "acme" }, {}],
  ["member.invite", "invite_member", { email: "n@x.test" }, {}],
  ["member.invite", "cancel_invitation", { id: INV }, {}],
  ["member.remove", "set_member_status", { account_id: BOB, status: "suspended" }, {}],
  ["permission_group.assign", "assign_member_groups", { account_id: BOB, group_ids: [G_LOW] }, {}],
  ["permission_group.manage", "save_permission_group", { name: "x", permission_keys: ["contact.read"], site_scope: "all", site_ids: [] }, {}],
  ["permission_group.manage", "delete_permission_group", { id: G_LOW }, {}],
];
for (const [key, name, args] of cases) {
  reset();
  assert.ok(denied(await call(["contact.read", "workspace.settings", "workspace.delete", "member.invite", "member.remove", "permission_group.assign", "permission_group.manage"].filter((k) => k !== key), name, args), /permission/), `${name}: 키 없음 거부`);
  assert.equal(writes.length, 0, `${name}: 거부하면 아무것도 쓰지 않는다`);
  reset();
  const r = await call([key, "contact.read"], name, args);
  assert.equal(r.isError, undefined, `${name}: 허용 ${r.content[0].text}`);
}

// 규칙 1: 토큰이 갖지 않은 키를 남에게 줄 수 없다(그룹 저장, 역할 배정, 초대)
reset();
assert.ok(denied(await call(["permission_group.manage", "contact.read"], "save_permission_group", { name: "g", permission_keys: ["workspace.delete"], site_scope: "all", site_ids: [] }), /Can't grant workspace.delete/), "새 그룹에 없는 키");
assert.equal(db.permission_groups.length, 4, "거부하면 그룹이 안 생긴다");
assert.ok(denied(await call(["permission_group.manage", "contact.read"], "save_permission_group", { id: G_LOW, name: "low", permission_keys: ["contact.read", "workspace.delete"], site_scope: "all", site_ids: [] }), /Can't grant/), "기존 그룹에 키 추가");
assert.equal((await call(["permission_group.manage", "contact.read"], "save_permission_group", { id: G_HIGH, name: "high2", permission_keys: ["contact.read", "workspace.delete"], site_scope: "all", site_ids: [] })).isError, undefined, "원래 있던 키를 남기는 저장은 허용");
assert.ok(denied(await call(["permission_group.assign", "contact.read"], "assign_member_groups", { account_id: BOB, group_ids: [G_HIGH] }), /Can't grant workspace.delete/), "갖지 않은 키의 그룹 배정");
assert.equal((await call(["permission_group.assign", "contact.read", "workspace.delete"], "assign_member_groups", { account_id: BOB, group_ids: [G_HIGH] })).isError, undefined, "가진 키면 배정");
assert.ok(denied(await call(["member.invite", "permission_group.assign", "contact.read"], "invite_member", { email: "z@x.test", group_ids: [G_HIGH] }), /Can't grant/), "초대로 높은 그룹");
reset();
const inv = JSON.parse((await call(["member.invite", "contact.read"], "invite_member", { email: "z@x.test", group_ids: [G_LOW] })).content[0].text);
assert.deepEqual(inv.group_ids, [], "permission_group.assign 이 없으면 그룹 없이 초대");
assert.ok(mails >= 1, "초대 메일 발송");

// 규칙 2: 자기 자신의 권한을 올리는 변경 거부
reset();
assert.ok(denied(await call(["permission_group.assign", "contact.read"], "assign_member_groups", { account_id: ME, group_ids: [G_MINE, G_LOW] }), /own permissions/), "내게 새 그룹 붙이기");
assert.equal((await call(["permission_group.assign", "contact.read"], "assign_member_groups", { account_id: ME, group_ids: [] })).isError, undefined, "내 그룹을 빼는 것은 허용");
reset();
assert.ok(denied(await call(["permission_group.manage", "contact.read", "workspace.delete"], "save_permission_group", { id: G_MINE, name: "mine", permission_keys: ["contact.read", "workspace.delete"], site_scope: "selected", site_ids: [SITE] }), /own permissions/), "내 그룹에 키 추가");
assert.ok(denied(await call(["permission_group.manage", "contact.read"], "save_permission_group", { id: G_MINE, name: "mine", permission_keys: ["contact.read"], site_scope: "all", site_ids: [] }), /own permissions/), "내 그룹 사이트 범위 넓히기");
assert.equal((await call(["permission_group.manage", "contact.read"], "save_permission_group", { id: G_MINE, name: "mine2", permission_keys: [], site_scope: "selected", site_ids: [SITE] })).isError, undefined, "내 그룹을 줄이는 것은 허용");

// 규칙 3: 삭제는 confirm_slug 가 같을 때만
reset();
assert.ok(denied(await call(["workspace.delete"], "delete_workspace", { confirm_slug: "Acme" }), /confirm_slug/), "slug 불일치");
assert.equal(db.workspaces[0].deleted_at, null);
assert.equal((await call(["workspace.delete"], "delete_workspace", { confirm_slug: "acme" })).isError, undefined);
assert.ok(db.workspaces[0].deleted_at, "삭제 예약됨");

// 소유자 보호, 다른 워크스페이스 객체는 not_found
reset();
assert.ok(denied(await call(["member.remove"], "set_member_status", { account_id: OWNER, status: "remove" }), /owner/), "소유자 제거 거부");
assert.ok(denied(await call(["member.invite"], "cancel_invitation", { id: INV_OTHER }), /Not found/), "남의 워크스페이스 초대");
assert.ok(denied(await call(["permission_group.manage"], "delete_permission_group", { id: G_OTHER }), /Not found/), "남의 워크스페이스 그룹 삭제");
assert.ok(denied(await call(["permission_group.manage"], "save_permission_group", { id: G_OTHER, name: "x", permission_keys: [], site_scope: "all", site_ids: [] }), /Not found/), "남의 워크스페이스 그룹 저장");
assert.ok(denied(await call(["permission_group.assign"], "assign_member_groups", { account_id: "zz", group_ids: [] }), /Not found/), "멤버 아닌 계정");
assert.equal(db.permission_groups.length, 4);

// audit: 삭제, 멤버 제거, 그룹 삭제는 이벤트와 permission 처리 기록(멤버 제거, 그룹 삭제)을 남기고 via mcp 로 구분한다
reset();
await call(["member.remove"], "set_member_status", { account_id: BOB, status: "remove" });
await call(["permission_group.manage"], "delete_permission_group", { id: G_LOW });
await call(["workspace.delete"], "delete_workspace", { confirm_slug: "acme" });
for (const ty of ["member.removed", "permission_group.deleted", "workspace.delete_requested"]) {
  const e = events(ty);
  assert.equal(e.length, 1, `${ty} 이벤트`);
  assert.equal((e[0].body.p_actor as { id: string }).id, ME);
  assert.equal((e[0].body.p_payload as Row).via, "mcp");
}
assert.deepEqual(permLogs().map((w) => w.body.action).sort(), ["permission.member.removed", "permission.permission_group.deleted"], "권한 변경은 처리 기록에도 남는다");

console.log("mcp-settings: ok");
srv.close();
