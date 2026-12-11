// MCP 설문 도구 시험. 작은 가짜 PostgREST 서버(메모리)에 실제 도구 코드(src/lib/mcp/forms.ts)를 붙인다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-mcp-form.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";

const S1 = "11111111-1111-1111-1111-111111111111", S2 = "22222222-2222-2222-2222-222222222222";
const F1 = "f1111111-1111-1111-1111-111111111111", F2 = "f2222222-2222-2222-2222-222222222222", FL = "f3333333-3333-3333-3333-333333333333", FB = "fbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
// 계정별 키: 값은 그 키가 적용되는 사이트. u1 은 S1 에 전부, u2 는 form.read 만, u3 은 S2 에만 manage
const grants = {
  u1: { "form.read": [S1], "form.manage": [S1], "form.delete": [S1] },
  u2: { "form.read": [S1] },
  u3: { "form.manage": [S2] },
};
const mk = (id, ws, site, status, title = "설문") => ({ id, workspace_id: ws, widget_id: site, title, status, submit_by: "anyone", done_message: "ok", popup_close_seconds: null, verify_contact: false, one_per_person: false, allow_draft: false, notify_mode: "site", notify_config: { enabled: true }, header_source: "site", header_name: null, header_icon: null, created_at: "2026-12-01", archived_at: null });
const db = { forms: [mk(F1, "wA", S1, "closed"), mk(F2, "wA", S2, "open"), mk(FL, "wA", S1, "locked"), mk(FB, "wB", S1, "open")] };
const questions = [{ form_id: F1, key: "a", kind: "short_text", label: "A", required: false, hidden: false, placeholder: "", help_text: "", options: [], position: 0 }];
const events = [], saves = [];
let limit = false;
const sitesFor = (acc, keys) => [...new Set(keys.flatMap((k) => grants[acc]?.[k] ?? []))];

const srv = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url, "http://x");
    if (u.pathname.includes("/storage/")) { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ Key: "ok" })); } // 아이콘 올리기
    const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop();
    const single = (req.headers.accept ?? "").includes("object");
    const out = (v, code = 200) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/rpc/")) {
      if (last === "account_has_site_permission") return out(body.p_site !== null && sitesFor(body.p_account, body.p_keys).includes(body.p_site));
      if (last === "account_site_ids") return out(sitesFor(body.p_account, body.p_keys));
      if (last === "emit_event") { events.push(body); return out(null); }
      if (last === "cmd_form_save") { saves.push(body); return out({ count: body.p_questions.length }); }
      return out(null);
    }
    const filt = (r) => [...u.searchParams].every(([k, v]) => {
      if (v.startsWith("eq.")) return String(r[k]) === v.slice(3);
      const m = v.match(/^in\.\((.*)\)$/);
      return m ? m[1].split(",").includes(r[k]) : true;
    });
    const tbl = last === "workspaces" ? [{ id: "wA", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "own", deleted_at: null, locked_at: null }]
      : last === "accounts" ? [{ id: u.searchParams.get("id")?.slice(3), email: "a@b.c", name: null, locale: "ko" }]
      : last === "widgets" ? [{ id: S1, workspace_id: "wA" }, { id: S2, workspace_id: "wA" }]
      : last === "form_questions" ? questions : db.forms;
    if (req.method === "POST" && last === "forms") {
      if (limit) return out({ message: "form_limit" }, 400);
      const row = mk("f9999999-9999-9999-9999-999999999999", body.workspace_id, body.widget_id, body.status, body.title); db.forms.push(row); return out(row, 201);
    }
    if (req.method === "PATCH") { for (const r of tbl.filter(filt)) Object.assign(r, body); return out([], 204); }
    if (req.method === "DELETE") { db.forms = db.forms.filter((r) => !filt(r)); return out([]); }
    const rows = tbl.filter(filt);
    return single ? (rows[0] ? out(rows[0]) : out({ message: "none" }, 406)) : out(rows);
  });
});
await new Promise((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${srv.address().port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { registerForms } = await import("../src/lib/mcp/forms.ts");
const tools = {};
registerForms({ registerTool: (n, _c, h) => { tools[n] = h; } });
const call = (acc, name, args, drop = []) => {
  const t = { tokenId: "t1", workspaceId: "wA", accountId: acc, keys: new Set(Object.keys(grants[acc]).filter((k) => !drop.includes(k))) };
  return tools[name](args, { http: { authInfo: { extra: { tok: t } } } });
};
const data = (r) => JSON.parse(r.content[0].text);
const NAMES = ["list_forms", "get_form", "create_form", "update_form", "set_form_status", "delete_form"];
assert.deepEqual(NAMES.filter((n) => !tools[n]), [], "여섯 도구가 등록된다");

// 성공 호출
assert.deepEqual(data(await call("u1", "list_forms", {})).map((f) => f.id).sort(), [F1, FL].sort(), "S1 의 설문만(S2, 다른 워크스페이스 제외)");
assert.equal(data(await call("u1", "get_form", { form_id: F1 })).questions[0].key, "a", "get_form 질문");
const made = data(await call("u1", "create_form", { site_id: S1, title: "새" }));
assert.ok(made.form_id, "create_form");
assert.equal((await call("u1", "update_form", { form_id: F1, title: "T", add_questions: [{ key: "b", kind: "email", label: "B" }] })).isError, undefined, "update_form");
assert.deepEqual(saves.at(-1).p_questions.map((q) => q.key), ["a", "b"], "질문 추가는 뒤에 붙는다");
assert.equal(saves.at(-1).p_title, "T");
assert.equal((await call("u1", "update_form", { form_id: F1, settings: { done_message: "고마워요" }, submit_by: "verified" })).isError, undefined, "설정");
assert.equal(db.forms.find((f) => f.id === F1).submit_by, "verified");
assert.equal(data(await call("u1", "set_form_status", { form_id: F1, status: "open" })).status, "open", "공개");
assert.equal(data(await call("u1", "set_form_status", { form_id: F1, status: "archived" })).status, "archived", "보관");
assert.equal(data(await call("u1", "set_form_status", { form_id: F1, status: "unarchive" })).status, "closed", "꺼내기");
assert.equal((await call("u1", "delete_form", { form_id: F1 })).isError, undefined, "delete_form");
assert.ok(!db.forms.some((f) => f.id === F1));

// 권한: form.read 만 있는 토큰은 읽기만
assert.equal((await call("u2", "list_forms", {})).isError, undefined, "read 허용");
for (const [n, a] of [["create_form", { site_id: S1 }], ["update_form", { form_id: FL, title: "x" }], ["set_form_status", { form_id: FL, status: "open" }], ["delete_form", { form_id: FL }]])
  assert.match((await call("u2", n, a)).content[0].text, /permission/, n + " 거부");
const none = (r) => assert.equal(r.isError, true);
assert.deepEqual(data(await call("u3", "list_forms", {})).map((f) => f.id), [F2], "manage 는 읽기를 포함하고 자기 사이트만 본다");
none(await call("u3", "get_form", { form_id: F1 })); // 다른 사이트
none(await call("u1", "delete_form", { form_id: FL }, ["form.delete"])); // manage 로는 못 지운다
// 다른 사이트와 다른 워크스페이스의 설문 id 는 없는 설문과 같다
for (const id of [F2, FB]) { assert.match((await call("u1", "get_form", { form_id: id })).content[0].text, /Not found/, "get " + id); assert.match((await call("u1", "update_form", { form_id: id, title: "x" })).content[0].text, /Not found|permission/, "update " + id); }
assert.match((await call("u1", "delete_form", { form_id: FB })).content[0].text, /Not found/);
assert.ok(db.forms.some((f) => f.id === FB) && db.forms.some((f) => f.id === F2), "남의 설문은 남아 있다");

// 콘솔과 같은 오류 코드
assert.match((await call("u1", "update_form", { form_id: FL, title: "x" })).content[0].text, /form_closed:locked/, "잠긴 설문");
assert.match((await call("u1", "set_form_status", { form_id: FL, status: "open" })).content[0].text, /form_closed:locked/);
limit = true;
assert.match((await call("u1", "create_form", { site_id: S1 })).content[0].text, /form_limit|limit/, "Free 한도");

// 감사 기록: 생성, 수정, 상태 변경(3번 + 공유 창 접근 변경이 공개 상태를 바꾼 1번), 삭제
const types = events.map((e) => e.p_type);
for (const t of ["form.created", "form.updated", "form.status_changed", "form.deleted"]) assert.ok(types.includes(t), t);
assert.equal(types.filter((t) => t === "form.status_changed").length, 4);
for (const t of ["form.created", "form.deleted"]) assert.equal(types.filter((x) => x === t).length, 1, t + " 한 번");
assert.equal(types.filter((t) => t === "form.updated").length, 3, "수정 op 마다 한 번(질문 저장, 설정, 접근)");
assert.ok(events.every((e) => e.p_payload.via === "mcp"));
// 질문 설정 네 가지: get_form 이 돌려주고 update_form 이 cmd_form_save 로 넘기며 잘못된 값은 오류
if (!db.forms.some((f) => f.id === F1)) db.forms.push(mk(F1, "wA", S1, "closed")); // 앞 시험이 지웠다
Object.assign(questions[0], { max_length: 50, display: "buttons", max_choices: null, allow_other: false });
assert.equal(data(await call("u1", "get_form", { form_id: F1 })).questions[0].max_length, 50, "get_form 이 설정을 돌려준다");
saves.length = 0;
const ok = await call("u1", "update_form", { form_id: F1, questions: [
  { key: "a", kind: "short_text", label: "A", max_length: 30 },
  { key: "p", kind: "single_choice", label: "P", options: ["x", "y"], display: "select", allow_other: true },
  { key: "m", kind: "multi_choice", label: "M", options: ["x", "y"], max_choices: 2 },
] });
assert.equal(ok.isError, undefined, "설정 저장");
const sq = saves[0].p_questions;
assert.deepEqual([sq[0].max_length, sq[1].display, sq[1].allow_other, sq[2].max_choices], [30, "select", true, 2], "저장 본문");
assert.deepEqual([sq[1].max_length, sq[2].display, sq[0].allow_other], [null, "buttons", false], "해당 없는 설정은 기본값");
const before = saves.length;
for (const bad of [{ key: "a", kind: "short_text", label: "A", max_length: 501 }, { key: "a", kind: "long_text", label: "A", max_length: 0 }, { key: "m", kind: "multi_choice", label: "M", options: ["x"], max_choices: 0 }, { key: "p", kind: "single_choice", label: "P", options: ["x"], display: "grid" }]) {
  const r = await call("u1", "update_form", { form_id: F1, questions: [bad] });
  assert.equal(r.isError, true, "잘못된 값은 오류: " + JSON.stringify(bad));
}
assert.equal(saves.length, before, "잘못된 값은 저장하지 않는다");

// 위쪽 표시: workspace -> form(이름, 아이콘) -> site 순서로 바꾸고 get_form 으로 읽는다
{
  const png = Buffer.alloc(33); Buffer.from("89504e470d0a1a0a", "hex").copy(png); png.write("IHDR", 12); png.writeUInt32BE(32, 16); png.writeUInt32BE(32, 20);
  const FH = made.form_id; // 앞에서 create_form 으로 만든 설문
  const hdr = async () => { const f = data(await call("u1", "get_form", { form_id: FH })); return [f.header_source, f.header_name, f.header_icon]; };
  const n0 = events.length;
  { const r = await call("u1", "update_form", { form_id: FH, header_source: "workspace" }); assert.equal(r.isError, undefined, r.content[0].text); }
  assert.deepEqual(await hdr(), ["workspace", null, null]);
  const bad = await call("u1", "update_form", { form_id: FH, header_source: "form" });
  assert.equal(bad.isError, true); console.log("header_name_required 응답:", bad.content[0].text);
  assert.match(bad.content[0].text, /^header_name_required: /);
  assert.equal((await call("u1", "update_form", { form_id: FH, header_source: "form", header_name: "고객지원", header_icon: { content_type: "image/png", data_base64: png.toString("base64") } })).isError, undefined);
  const [s2, n2, i2] = await hdr(); assert.deepEqual([s2, n2], ["form", "고객지원"]); assert.match(i2, /branding\/wA\/form-/);
  assert.equal((await call("u1", "update_form", { form_id: FH, header_source: "site", header_icon: null })).isError, undefined);
  assert.deepEqual(await hdr(), ["site", "고객지원", null]);
  assert.equal(data(await call("u1", "list_forms", {})).find((f) => f.id === FH).header_source, "site", "list_forms 에도 있다");
  const ups = events.slice(n0).filter((e) => e.p_type === "form.updated").map((e) => e.p_payload);
  assert.equal(ups.length, 3, "저장마다 form.updated 한 번(거절된 호출은 없다)");
  assert.deepEqual(ups.map((p) => p.changed), [["header_source"], ["header_source", "header_name", "header_icon"], ["header_source", "header_icon"]]);
  console.log("header 이벤트 payload:", JSON.stringify(ups));
}
console.log("test-mcp-form ok");
srv.close();
