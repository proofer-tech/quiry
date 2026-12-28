// MCP 설문 응답 도구 시험: 가리기, 거르기, CSV(순수 함수)와 권한 거부(도구 등록). DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-form-responses.mjs
import assert from "node:assert/strict";
import Module from "node:module";
// next/navigation 은 react-server 조건에서 불러오다 createContext 오류가 나므로 대역으로 바꾼다
const load = Module._load;
Module._load = (req, ...rest) => (/next[\\/]navigation(\.js)?$/.test(req) ? {} : load(req, ...rest));
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
const { shape, csvOf, filterFromArgs, maskAnswers } = await import("../src/lib/form-responses");
const { registerFormResponses } = await import("../src/lib/mcp/form-responses");

const qs = [{ key: "name", kind: "short_text" }, { key: "mail", kind: "email" }, { key: "tel", kind: "phone" }];
const R = (id, answers, day, state, reply, ok = false) => ({ id, answers, submitted_at: `2026-12-0${day}T03:00:00Z`, conversation_id: null, contact_id: ok ? "c" : null, contact_verified: ok, import_id: null, state, reply });
const all = [R("1", { name: "가나", mail: "abc.def@example.com", tel: "+821012345678" }, 1, "open", "done"), R("2", { name: "다라", mail: "x@y.com" }, 2, "closed", "done", true), R("3", { name: "마바", mail: "q@z.com" }, 3, "open", "need")];

// 같은 필터(콘솔 parseFilter)로 같은 행 수
assert.equal(shape(all, qs, filterFromArgs({}), "", true).length, 3);
assert.deepEqual(shape(all, qs, filterFromArgs({ statuses: ["open"] }), "", true).map((r) => r.id), ["1", "3"]);
assert.deepEqual(shape(all, qs, filterFromArgs({ reply: "need" }), "", true).map((r) => r.id), ["3"]);
assert.deepEqual(shape(all, qs, filterFromArgs({ customer: "linked" }), "", true).map((r) => r.id), ["2"]);
assert.deepEqual(shape(all, qs, filterFromArgs({ from: "2026-12-02", to: "2026-12-02" }), "", true).map((r) => r.id), ["2"]);
assert.deepEqual(shape(all, qs, filterFromArgs({ text: { name: "inc:나" } }), "", true).map((r) => r.id), ["1"]);
assert.deepEqual(shape(all, qs, filterFromArgs({}), "다라", true).map((r) => r.id), ["2"]);

// CSV 는 거른 행만
const kept = shape(all, qs, filterFromArgs({ statuses: ["closed"] }), "", true);
const csv = csvOf(qs, kept, new Map([["c", "고객C"]]));
assert.equal(csv.split("\r\n").filter(Boolean).length, 2); // 머리 + 1행
assert.ok(csv.includes("다라") && !csv.includes("가나") && csv.includes("종료") && csv.includes("답장함") && csv.includes("고객C"));

// 연락처 질문 답은 pii 없으면 가려지고, 가린 값으로는 찾아지지 않는다
assert.notEqual(maskAnswers(all[0].answers, qs, false).mail, "abc.def@example.com");
assert.equal(maskAnswers(all[0].answers, qs, false).name, "가나");
assert.equal(shape(all, qs, filterFromArgs({}), "abc.def@example.com", false).length, 0);
assert.equal(shape(all, qs, filterFromArgs({}), "abc.def@example.com", true).length, 1);
assert.ok(!csvOf(qs, shape(all, qs, filterFromArgs({}), "", false), new Map()).includes("abc.def@example.com"));

// form.response.read, form.read 없는 토큰은 응답 도구에서 거부
const tools = new Map();
registerFormResponses({ registerTool: (n, _c, cb) => tools.set(n, cb) });
const call = (n, keys, args) => tools.get(n)(args, { http: { authInfo: { extra: { tok: { tokenId: "t", apiTokenId: "t", apiTokenName: "t", workspaceId: "w", accountId: "u", keys: new Set(keys) } } } } });
const id = "11111111-1111-1111-1111-111111111111";
for (const n of ["list_form_responses", "export_form_responses_csv"]) {
  const r = await call(n, ["form.read", "contact.pii.read"], { form_id: id, q: "", page: 1, per_page: 50 });
  assert.equal(r.isError, true); assert.match(r.content[0].text, /form\.response\.read/);
}
const old = await call("list_form_responses", ["form.response.read"], { form_id: id, states: ["wait"], q: "", page: 1, per_page: 50 });
assert.equal(old.isError, true); assert.match(old.content[0].text, /statuses/);
const r2 = await call("get_form_install_status", ["form.response.read"], { site_id: id });
assert.equal(r2.isError, true); assert.match(r2.content[0].text, /form\.read/);
console.log("ok");
