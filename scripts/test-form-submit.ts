// 설문 제출 경로 시험(DB 불필요, PostgREST 를 가짜로 바꾼다). DB 쪽은 scripts/test-form-submit.sql.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-submit.ts
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";

type Q = { key: string; kind: string; label: string; required: boolean; hidden: boolean; options: unknown; position: number };
const state = {
  form: { id: "11111111-1111-1111-1111-111111111111", workspace_id: "w1", widget_id: "s1", title: "문의", status: "open", submit_by: "anyone", notify_mode: "site", notify_config: {} as { enabled?: boolean }, verify_contact: false, one_per_person: false, allow_draft: false },
  questions: [
    { key: "name", kind: "name", label: "이름", required: true, hidden: false, options: [], position: 0 },
    { key: "email", kind: "email", label: "이메일", required: true, hidden: false, options: [], position: 1 },
    { key: "plan", kind: "single_choice", label: "플랜", required: false, hidden: false, options: ["a", "b"], position: 2 },
    { key: "src", kind: "short_text", label: "유입", required: false, hidden: true, options: [], position: 3 },
  ] as Q[],
  deleted: [] as string[], external: null as string | null, verifiedIdentity: null as null | { kind: string; value: string },
  recent: 0, saveCalls: [] as Record<string, unknown>[], draft: null as null | Record<string, unknown>, rpcError: "", rpcCalls: [] as Record<string, unknown>[], urls: [] as string[], events: [] as { type: string; payload: Record<string, unknown> }[],
};
const json = (b: unknown, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json", ...h } });
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = String(u); state.urls.push(url);
  if (url.includes("/rpc/emit_event")) { const a = JSON.parse(String(init?.body)); state.events.push({ type: a.p_type, payload: a.p_payload }); return json(1); }
  if (url.includes("/rpc/cmd_form_save")) { const a = JSON.parse(String(init?.body)); state.saveCalls.push(a); const keys = a.p_questions.map((q: { key: string }) => q.key); if (new Set(keys).size < keys.length) return new Response(JSON.stringify({ message: "duplicate_key:" + keys[0] }), { status: 400, headers: { "content-type": "application/json" } }); return json({ count: keys.length }); }
  if (url.includes("/rpc/cmd_form_submit")) { if (state.rpcError) return new Response(JSON.stringify({ message: state.rpcError }), { status: 400, headers: { "content-type": "application/json" } }); state.rpcCalls.push(JSON.parse(String(init?.body))); return json({ response_id: "r1", conversation_id: "c1" }); }
  if (url.includes("/deleted_forms")) return json(state.deleted.some((d) => url.includes(d)) ? { id: "x" } : null);
  if (url.includes("/form_responses") && url.includes("draft=eq.true") && (init?.method ?? "GET") === "GET" && !url.includes("select=id%2Cdraft")) return json(state.draft ? { id: "dr1", answers: state.draft } : null);
  if (url.includes("/form_responses") && (init?.method === "POST" || init?.method === "PATCH")) { const row = JSON.parse(String(init.body)); state.draft = row.answers; return json([row]); }
  if (url.includes("/form_responses")) return new Response(null, { status: 200, headers: { "content-range": `*/${state.recent}` } });
  if (url.includes("/form_questions")) return json(state.questions);
  if (url.includes("/widgets")) return json({ id: "s1" });
  if (url.includes("/forms") && init?.method === "POST") return json({ id: "new1" });
  if (url.includes("/forms")) return json(state.form && url.includes(state.form.id) ? state.form : null);
  if (url.includes("/contact_identities")) return json(state.verifiedIdentity ? [state.verifiedIdentity] : []);
  if (url.includes("/contacts")) return json({ external_id: state.external });
  if (url.includes("/workspaces")) return json({ id: "w1", slug: "a", name: "A", settings: {}, locked_at: "2026-01-01T00:00:00Z" });
  return json(null);
}) as typeof fetch;

const { submitForm, getDraft, saveDraft, validateAnswers, closedReason, composeBody } = await import("../src/lib/form-submit");
const { onOperatorEvent } = await import("../src/lib/notify/operator");
const v = { workspace: { id: "w1", slug: "a" }, widget: {}, deviceId: "d1", contactId: "k1" } as never;
const req = (ip = "1.1.1.1") => new Request("http://x/api/widget/form-submit", { headers: { "x-forwarded-for": ip } });
const body = (o: Record<string, unknown> = {}) => ({ form_id: state.form.id, values: { name: "하나", email: "a@b.co", src: "ad-1" }, ...o });
const status = async (p: Promise<unknown>) => { try { await p; return 200; } catch (e) { return (e as { status: number }).status; } };
const reset = () => { state.rpcCalls.length = 0; state.recent = 0; state.form.status = "open"; state.form.submit_by = "anyone"; state.external = null; state.verifiedIdentity = null; state.draft = null; state.rpcError = ""; Object.assign(state.form, { verify_contact: false, one_per_person: false, allow_draft: false }); };

// 검증
assert.deepEqual(validateAnswers(state.questions, { name: "하나", email: "a@b.co", src: "x", extra: "버림" }), { name: "하나", email: "a@b.co", src: "x" });
assert.throws(() => validateAnswers(state.questions, { email: "a@b.co" }), /invalid_answer:name/, "필수 누락");
assert.throws(() => validateAnswers(state.questions, { name: "n", email: "nope" }), /invalid_answer:email/, "이메일 형식");
assert.throws(() => validateAnswers(state.questions, { name: "n", email: "a@b.co", plan: "z" }), /invalid_answer:plan/, "선택지 밖");
assert.deepEqual(validateAnswers([{ ...state.questions[0], key: "tel", kind: "phone", required: false }], { tel: "010-1234-5678" }), { tel: "010-1234-5678" });
assert.throws(() => validateAnswers([{ ...state.questions[0], key: "tel", kind: "phone" }], { tel: "12" }), /invalid_answer:tel/, "전화 형식");
// 숨긴 질문은 필수여도 값을 그대로 저장하고 없어도 막지 않는다
assert.deepEqual(validateAnswers([{ ...state.questions[3], required: true }], { src: "그대로 <b>" }), { src: "그대로 <b>" });
assert.deepEqual(validateAnswers([{ ...state.questions[3], required: true }], {}), {});
assert.equal(composeBody(state.questions, { name: "하나", src: "x" }, "문의"), "이름: 하나", "숨긴 질문은 본문에 안 넣는다");
assert.equal(closedReason({ status: "locked", submit_by: "anyone" }, true), "locked");
assert.equal(closedReason({ status: "open", submit_by: "verified" }, false), "verified");
assert.equal(closedReason({ status: "open", submit_by: "private" }, true), "private");

// 정상 제출: rpc 한 번. 확인 안 된 이메일은 고객 연결 없음
reset(); assert.equal((await submitForm(v, req(), body()) as { ok: boolean }).ok, true);
assert.equal(state.rpcCalls.length, 1); assert.equal(state.rpcCalls[0].p_verified, false, "확인 안 된 이메일은 합치지 않는다");
assert.equal(state.rpcCalls[0].p_form, state.form.id);
// 회원 ID 로 확인된 제출
reset(); state.external = "user-9"; await submitForm(v, req(), body()); assert.equal(state.rpcCalls[0].p_verified, true);
// 인증한 연락처와 같은 이메일
reset(); state.verifiedIdentity = { kind: "email", value: "a@b.co" }; await submitForm(v, req(), body()); assert.equal(state.rpcCalls[0].p_verified, true);
reset(); state.verifiedIdentity = { kind: "email", value: "other@b.co" }; await submitForm(v, req(), body()); assert.equal(state.rpcCalls[0].p_verified, false);
// 함정 칸: 200, 저장 안 함
reset(); assert.deepEqual(await submitForm(v, req(), body({ website: "http://spam" })), { ok: true }); assert.equal(state.rpcCalls.length, 0);
// 횟수 제한: 429
reset(); state.recent = 5; assert.equal(await status(submitForm(v, req(), body())), 429); assert.equal(state.rpcCalls.length, 0);
// 잠김, 보관됨, 비공개, 확인 필요
for (const st of ["locked", "archived"]) { reset(); state.form.status = st; assert.equal(await status(submitForm(v, req(), body())), 403, st); assert.equal(state.rpcCalls.length, 0, st); }
reset(); state.form.submit_by = "private"; assert.equal(await status(submitForm(v, req(), body())), 403);
reset(); state.form.submit_by = "verified"; assert.equal(await status(submitForm(v, req(), body())), 403); state.external = "u"; assert.equal(await status(submitForm(v, req(), body())), 200);
// 지운 설문: 403 form_closed:deleted, 저장 안 함. 없는 id 는 404
reset(); state.deleted = ["22222222-2222-2222-2222-222222222222"];
{ const e = await submitForm(v, req(), { ...body(), form_id: "22222222-2222-2222-2222-222222222222" }).catch((x) => x); assert.equal(e.status, 403); assert.match(e.message, /form_closed:deleted/); }
assert.equal(await status(submitForm(v, req(), { ...body(), form_id: "44444444-4444-4444-4444-444444444444" })), 404);
assert.equal(state.rpcCalls.length, 0); state.deleted = [];
// 다른 워크스페이스 설문은 없는 설문과 같다
reset(); state.form = { ...state.form, id: "zz" }; assert.equal(await status(submitForm(v, req(), { ...body(), form_id: "zz" })), 404); state.form.id = "11111111-1111-1111-1111-111111111111";

// 연락처 인증: 코드 확인(인증된 연락처) 전 제출 거부, 확인 뒤 제출 허용하고 응답을 고객에 잇는다
reset(); state.form.verify_contact = true;
assert.equal(await status(submitForm(v, req(), body())), 403); assert.equal(state.rpcCalls.length, 0, "인증 전 제출은 저장 안 함");
state.verifiedIdentity = { kind: "email", value: "other@b.co" };
assert.equal(await status(submitForm(v, req(), body())), 200); assert.equal(state.rpcCalls[0].p_verified, true, "인증 연락처가 있으면 고객에 잇는다");
// 한 사람당 하나: 인증 연락처가 없으면 거부, 둘째 제출은 이미 응답함(409)
reset(); state.form.one_per_person = true;
assert.equal(await status(submitForm(v, req(), body())), 403, "인증 없이는 한 사람을 가를 수 없다");
state.verifiedIdentity = { kind: "email", value: "a@b.co" };
assert.equal(await status(submitForm(v, req(), body())), 200);
state.rpcError = "already_responded";
let dup: { status: number; message: string } | null = null; try { await submitForm(v, req(), body()); } catch (e) { dup = e as never; }
assert.equal(dup?.status, 409); assert.match(String(dup?.message), /already_responded/);
// 임시저장: 인증 연락처로 저장하고 다시 열면 그대로
reset(); state.form.allow_draft = true;
assert.equal(await status(saveDraft(v, body({ values: { name: "하나" } }))), 403, "인증 전 임시저장 거부");
state.verifiedIdentity = { kind: "email", value: "a@b.co" };
await saveDraft(v, body({ values: { name: "하나", email: "a@b.co", extra: "버림", plan: "b" } }));
assert.deepEqual((await getDraft(v, body()) as { values: unknown }).values, { name: "하나", email: "a@b.co", plan: "b" });
reset(); assert.equal(await status(getDraft(v, body())), 403, "임시저장을 끈 설문");

// 질문 저장 op: 종류 검증, 선택지는 고르기 종류만, 키 중복은 400 duplicate_key, 다른 워크스페이스 설문은 404
const { formOp } = await import("../src/lib/form-ops");
const ctx = { workspace: { id: "w1" }, account: { id: "a1" }, isOwner: true, locale: "ko", permissions: new Set() } as never;
const q = (key: string, o: Record<string, unknown> = {}) => ({ key, kind: "short_text", label: key, ...o });
reset(); state.form.status = "open";
let r = await formOp(ctx, "form-save", { form_id: state.form.id, title: "t", questions: [q("a"), q("b", { kind: "single_choice", options: ["x", " ", "y"] }), q("c", { options: ["z"] })] });
assert.equal(r?.status, 200);
const sent = state.saveCalls.at(-1)!.p_questions as { key: string; options: string[] }[];
assert.deepEqual(sent.map((x) => x.key), ["a", "b", "c"], "순서 그대로"); assert.deepEqual(sent[1].options, ["x", "y"]); assert.deepEqual(sent[2].options, []); assert.ok(!("reply_contact" in sent[0]), "reply_contact 입력은 받지 않는다");
r = await formOp(ctx, "form-save", { form_id: state.form.id, title: "t", questions: [q("email")] }); assert.equal(r?.status, 400, "짧은 글이 예약 키 email 을 쓰면 거절"); assert.equal((r?.body as { error: string }).error, "invalid_setting");
r = await formOp(ctx, "form-save", { form_id: state.form.id, title: "t", questions: [q("a"), q("a")] }); assert.equal(r?.status, 400); assert.equal((r?.body as { error: string }).error, "duplicate_key");
r = await formOp(ctx, "form-save", { form_id: state.form.id, title: "t", questions: [q("a", { kind: "nope" })] }); assert.equal(r?.status, 400);
const keep = state.form; state.form = null as never; // 다른 워크스페이스 설문은 조회가 비어 404
r = await formOp(ctx, "form-save", { form_id: "22222222-2222-2222-2222-222222222222", title: "t", questions: [] }); assert.equal(r?.status, 404); state.form = keep;
state.form.status = "locked"; r = await formOp(ctx, "form-save", { form_id: state.form.id, title: "t", questions: [] }); assert.equal(r?.status, 403, "잠긴 설문은 고칠 수 없다"); state.form.status = "open";
assert.equal(await formOp(ctx, "other", {}), null);
// form.* 이벤트: 성공한 op 만 낸다(위 저장은 form.updated 한 번, 실패한 저장은 없음)
assert.deepEqual(state.events.map((e) => e.type), ["form.updated"]); assert.equal(state.events[0].payload.change, "save"); assert.equal(state.events[0].payload.form_id, state.form.id);
state.events.length = 0; state.form.status = "closed";
await formOp(ctx, "form-status", { form_id: state.form.id, status: "open" }); await formOp(ctx, "form-archive", { form_id: state.form.id });
assert.deepEqual(state.events.map((e) => e.type), ["form.status_changed", "form.status_changed"]); assert.equal(state.events[1].payload.status, "archived");
state.events.length = 0; state.form.status = "open";
await formOp(ctx, "form-create", { site_id: "11111111-1111-1111-1111-111111111111" }); await formOp(ctx, "form-delete", { form_id: state.form.id });
assert.deepEqual(state.events.map((e) => e.type), ["form.created", "form.deleted"]); assert.equal(state.events[0].payload.form_id, "new1");
state.form.status = "open";

// 알림: 설문 '이 설문만 따로' 끔이면 무시, '사이트와 같게'면 사이트와 워크스페이스 판정으로 넘어간다
const ev = { id: 1, workspace_id: "w1", type: "conversation.opened", aggregate_type: "conversation", aggregate_id: "c1", actor: {}, payload: { conversation_id: "c1", form_id: state.form.id }, created_at: "" };
const wsCalls = () => state.urls.filter((x) => x.includes("/workspaces")).length;
reset(); state.form.notify_mode = "custom"; state.form.notify_config = { enabled: false };
let n0 = wsCalls(); assert.equal((await onOperatorEvent(ev as never)).result, "ignored"); assert.equal(wsCalls(), n0, "끈 설문은 사이트 판정까지 가지 않는다");
state.form.notify_mode = "site"; n0 = wsCalls(); await onOperatorEvent(ev as never); assert.equal(wsCalls(), n0 + 1, "사이트와 같게면 사이트 설정으로 넘어간다");
state.form.notify_mode = "custom"; state.form.notify_config = { enabled: true }; n0 = wsCalls(); await onOperatorEvent(ev as never); assert.equal(wsCalls(), n0 + 1, "따로 켬이면 보낸다");

// 질문 설정 네 가지: 최대 글자 수(기본 100/2000), 개수 제한, 기타 허용
{
  const Q = (o: Record<string, unknown>) => ({ required: false, hidden: false, label: "q", options: [], ...o }) as never;
  const sh = Q({ key: "s", kind: "short_text" }), lg = Q({ key: "l", kind: "long_text" }), sh5 = Q({ key: "s", kind: "short_text", max_length: 5 });
  assert.deepEqual(validateAnswers([sh], { s: "가".repeat(100) }), { s: "가".repeat(100) }, "짧은 글 기본 100자는 통과");
  assert.throws(() => validateAnswers([sh], { s: "가".repeat(101) }), /invalid_answer:s/, "짧은 글 기본 100자 초과는 거절");
  assert.equal((validateAnswers([lg], { l: "a".repeat(2000) }).l as string).length, 2000);
  assert.throws(() => validateAnswers([lg], { l: "a".repeat(2001) }), /invalid_answer:l/, "긴 글 기본 2000자 초과는 거절");
  assert.throws(() => validateAnswers([sh5], { s: "abcdef" }), /invalid_answer:s/, "설정한 5자 초과는 거절");
  assert.deepEqual(validateAnswers([sh5], { s: "abcde" }), { s: "abcde" });
  const multi = (o: Record<string, unknown>) => Q({ key: "m", kind: "multi_choice", options: ["a", "b", "c"], ...o });
  assert.deepEqual(validateAnswers([multi({})], { m: ["a", "b", "c"] }), { m: ["a", "b", "c"] }, "제한 없음");
  assert.throws(() => validateAnswers([multi({ max_choices: 2 })], { m: ["a", "b", "c"] }), /invalid_answer:m/, "개수 초과는 거절");
  assert.deepEqual(validateAnswers([multi({ max_choices: 2 })], { m: ["a", "b"] }), { m: ["a", "b"] });
  assert.throws(() => validateAnswers([multi({})], { m: ["a", "직접"] }), /invalid_answer:m/, "기타 없는 설문의 기타 값은 거절");
  assert.deepEqual(validateAnswers([multi({ allow_other: true })], { m: ["a", "직접"] }), { m: ["a", "직접"] }, "기타 허용");
  assert.throws(() => validateAnswers([multi({ allow_other: true, max_choices: 2 })], { m: ["a", "b", "직접"] }), /invalid_answer:m/, "기타도 개수에 센다");
  assert.throws(() => validateAnswers([multi({ allow_other: true })], { m: ["가".repeat(201)] }), /invalid_answer:m/, "기타 200자 초과");
  const one = (o: Record<string, unknown>) => Q({ key: "o", kind: "single_choice", options: ["a", "b"], ...o });
  assert.throws(() => validateAnswers([one({})], { o: "직접" }), /invalid_answer:o/, "기타 없는 하나 고르기");
  assert.deepEqual(validateAnswers([one({ allow_other: true })], { o: "직접" }), { o: "직접" });
  // 기타 답이 본문과 CSV 셀에서 깨지지 않는다(쉼표, 따옴표, 줄바꿈)
  const { csvCell } = await import("../src/lib/import-csv");
  const odd = '직접, "인용"\n둘째 줄';
  const cell = csvCell(odd);
  assert.ok(cell.startsWith('"') && cell.endsWith('"') && cell.includes('""인용""'), `csv 셀: ${cell}`);
  assert.ok(composeBody([multi({ allow_other: true })], { m: ["a", odd] }, "t").includes(odd));
}
console.log("form-submit ok");
