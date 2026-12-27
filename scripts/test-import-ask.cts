// 가져오기의 질문과 숫자(src/lib/import-ask.ts) 시험: 시안의 세 파일 모양, 대상 수, 권한과 서비스, 문구 날짜, 한도, 열 바꾸기. DB 불필요: 가짜 PostgREST 서버.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-ask.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { PlanView } from "../src/lib/import-ask";

const id = (n: number) => `${String(n).repeat(8)}-0000-0000-0000-000000000000`;
const [A, B, C, TERMS_A, OLD, OPT] = [1, 2, 3, 4, 5, 6].map(id);
const site = (i: string, name: string) => ({ id: i, workspace_id: "w", name, display_name: null, allowed_origins: [], created_at: "2025-01-01" });
const def = (i: number, name: string) => ({ id: id(i), workspace_id: "w", name, kind: "text", options: null, position: i, deleted_at: null });
const person = (i: string) => ({ id: i, workspace_id: "w", name: "기존", memo: null, external_id: null, merged_into: null, deleted_at: null, send_mail_off_at: null });
const tables: Record<string, Record<string, unknown>[]> = {
  workspaces: [{ id: "w", plan: "partner", plan_override: null, settings: { services: { term: true } } }],
  widgets: [site(A, "with CTO"), site(B, "pofol"), site(C, "proofer.tech")],
  contact_field_defs: [def(7, "회사"), def(8, "직책")],
  consent_items: [{ id: TERMS_A, workspace_id: "w", widget_id: A, name: "이용약관", template_key: null }],
  consent_texts: [],
  contacts: [person(OLD), person(OPT)],
  contact_identities: [{ workspace_id: "w", contact_id: OLD, kind: "email", value: "old@x.co" }, { workspace_id: "w", contact_id: OPT, kind: "email", value: "opt@x.co" }],
  consents: [], consent_events: [],
};
let contactCount = 2;
// PostgREST 의 eq, in, is, not.is 와 head 수 세기만 흉내 낸다
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"), table = u.pathname.split("/").pop()!;
  res.setHeader("content-type", "application/json");
  if (req.method === "HEAD") { res.setHeader("content-range", `*/${contactCount}`); return res.end(); }
  const rows = (tables[table] ?? []).filter((r) => [...u.searchParams].every(([k, v]) => {
    if (["select", "order", "limit", "offset"].includes(k)) return true;
    const x = r[k] ?? null;
    if (v.startsWith("eq.")) return String(x) === v.slice(3);
    if (v.startsWith("in.")) return v.slice(4, -1).split(",").map((y) => y.replace(/^"|"$/g, "")).includes(String(x));
    return v === "is.null" ? x === null : v === "not.is.null" ? x !== null : true;
  }));
  res.end(JSON.stringify(rows));
});

const csv = (rows: string[][]) => rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\r\n");
// 1. 회원 목록: 채널이 없는 광고 열, 동의한 날이 빈 줄, 날짜 없는 이용약관
const MEMBERS = csv([
  ["성명", "email", "연락처", "member_no", "가입일시", "마케팅수신", "마케팅수신일", "이용약관동의"],
  ["가", "a@x.co", "010-1000-0001", "M1", "2025-03-14 10:22", "Y", "2025-03-14", "Y"],
  ["나", "b@x.co", "010-1000-0002", "M2", "2025-03-15", "Y", "", "Y"],
  ["다", "c@x.co", "010-1000-0003", "M3", "2025-03-16", "N", "", "Y"],
  ["라", "opt@x.co", "010-1000-0004", "M4", "2020-01-01", "Y", "2020-01-01", "Y"],
  ["마", "old@x.co", "", "", "2025-03-17", "Y", "2025-03-17", "Y"],
  ["바", "a@x.co", "", "M1", "2025-03-14 10:22", "Y", "2025-03-14", "Y"], // 첫 줄과 같은 사람
  ["", "", "", "", "", "Y", "", "Y"], // 건너뛰는 줄
]);
const FIELDS = csv([["이름", "이메일", "휴대폰", "태그", "회사", "직책", "참여 동기"], ["한", "h@x.co", "010-2000-0001", "with CTO 3기", "루프랩", "CTO", "궁금해서"], ["두", "i@x.co", "", "", "", "", ""]]);
const STIBEE = csv([
  ["이메일 주소", "이름", "그룹", "광고성 정보 수신 동의", "구독일", "마지막 업데이트일", "광고성 정보 수신동의일", "광고성 정보 수신거부일", "구독 해지 사유"],
  ["s@x.co", "김", "뉴스레터", "동의함", "2025-01-02", "2025-04-01", "2025-03-14", "", ""],
  ["u@x.co", "이", "뉴스레터", "동의함", "2025-01-03", "2025-04-02", "", "", ""],
]);

(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const { askImport } = await import("../src/lib/import-ask");
  const can = { term: true, settings: true };
  const ask = async (text: string, answers?: unknown, o: { from?: "lead" | "term"; site?: string; can?: typeof can; L?: "ko" | "en" } = {}) => {
    const r = await askImport({ ws: "w", text, name: "t.csv", L: o.L ?? "ko", answers, can: o.can ?? can, from: o.from, site: o.site });
    assert.ok(!("error" in r), JSON.stringify(r));
    return r;
  };
  const shape = (v: PlanView) => v.questions.map((q) => [q.id, q.required]);
  const q = (v: PlanView, name: string) => v.questions.find((x) => x.id === name)!;
  const column = (v: PlanView, h: string) => v.columns.find((c) => c.header === h)!;

  // 질문의 종류, 순서, 필수 여부와 대상 수(번호 15, 16)
  let v = (await ask(MEMBERS)).view;
  assert.deepEqual(shape(v), [["site", true], ["ad_channel", true], ["no_date", true], ["terms", false]]);
  assert.deepEqual(v.questions.map((x) => x.count), [5, 4, 1, 5]);
  assert.equal(q(v, "ad_channel").text, "광고 수신에 Y로 적힌 4명은 무엇을 받기로 했나요?");
  assert.equal(q(v, "no_date").text, "1명은 광고 수신에 동의한 날이 비어 있어요. 어떻게 할까요?");
  assert.deepEqual(q(v, "no_date").options.map((o) => [o.value, o.count]), [["join", 1], ["drop", undefined]]);
  assert.deepEqual([v.left, v.ready, v.numbers.consents_saved, v.numbers.ad_mail, v.numbers.opted_out], [3, false, null, null, null]);
  assert.deepEqual([v.numbers.contacts, v.numbers.new, v.numbers.existing, v.numbers.terms, v.numbers.skipped, v.numbers.total_after], [5, 3, 2, 5, 1, 5], "줄이 아니라 사람으로 센다");
  assert.deepEqual(v.numbers.items_new, []);

  // 답 전에 "-" 로 보일 줄: 가정한 답으로 셌을 때 0 이 아닌 것만. 채널을 답하기 전에는 문자 줄이 없다
  assert.deepEqual(v.pending, ["consents_saved", "ad_mail", "old_consents"]);

  // from=term: 사이트를 묻지 않고 이용약관 문구가 필수
  v = (await ask(MEMBERS, {}, { from: "term", site: A })).view;
  assert.deepEqual([shape(v), v.left], [[["ad_channel", true], ["no_date", true], ["terms", true]], 3]);

  // 답을 모두 하면 숫자가 나온다(번호 17). 거부한 고객은 거부 그대로이고, 2년이 지난 동의를 센다
  tables.consents = [{ workspace_id: "w", contact_id: OPT, item_id: "m", status: "withdrawn" }];
  tables.consent_items.push({ id: "m", workspace_id: "w", widget_id: A, name: "이메일 광고성 정보 수신", template_key: "marketing_email" });
  tables.consent_events = [{ workspace_id: "w", contact_id: OLD, item_id: TERMS_A, kind: "granted", occurred_at: "2025-03-16T15:00:00+00:00", undone_at: null }];
  v = (await ask(MEMBERS, { site: A, ad_channel: "both", no_date: "join" })).view;
  assert.deepEqual([v.left, v.ready, v.nothing_to_save, v.pending], [0, true, false, []]);
  const n = v.numbers;
  assert.deepEqual([n.consents_existing, n.ad_mail, n.ad_sms, n.opted_out, n.terms, n.old_consents, n.no_consent], [1, 3, 4, 1, 5, 1, 0], "라의 2020년 문자 동의는 2년이 지났다");
  assert.equal(n.consents_saved, 4 + 4 + 5 - 1, "광고 메일과 문자 4건씩, 이용약관 5건에서 이미 있는 1건을 뺀다");
  assert.deepEqual(n.items_new, ["문자 광고성 정보 수신"]);
  assert.deepEqual([(await ask(MEMBERS, { site: A, ad_channel: "sms", no_date: "drop" })).view.numbers.ad_sms, n.fields_new, n.mail_off], [3, [], 0]);
  tables.consents = []; tables.consent_events = []; tables.consent_items.pop();

  // 열: 예시 값, 지금 자리, 고를 자리(번호 3, 18). 동의 열은 건너뛰기로 보이지 않고, columns 로 바꾸면 모두 다시 계산한다
  assert.deepEqual([column(v, "마케팅수신").to, column(v, "마케팅수신").to_label, column(v, "마케팅수신").example, column(v, "이용약관동의").to_label], ["ad", "광고 수신", "Y", "이용약관"]);
  assert.ok(column(v, "member_no").choices.some((c) => c.value === "extra") && v.columns.every((c) => c.to_label !== "가져오지 않음"));
  v = (await ask(MEMBERS, { site: A, columns: { "5": "extra", "6": "extra", "99": "ad", "0": "nope" } })).view;
  assert.deepEqual([shape(v), v.numbers.ad_mail], [[["site", true], ["extra:마케팅수신", true], ["extra:마케팅수신일", true], ["terms", false]], 0]);
  assert.equal(column(v, "마케팅수신").to_label, "가져오지 않음");

  // 2. 태그와 추가 정보
  v = (await ask(FIELDS)).view;
  assert.deepEqual([shape(v), v.questions.map((x) => x.count)], [[["site", true], ["extra:참여 동기", true]], [2, 1]]);
  assert.equal(q(v, "extra:참여 동기").text, "참여 동기는 어디에 넣을까요?");
  assert.deepEqual([column(v, "회사").to_label, column(v, "참여 동기").to_label], ["추가 필드 회사", "가져오지 않음"]);
  v = (await ask(FIELDS, { site: A, extra: { "참여 동기": "field" } })).view;
  assert.deepEqual([v.ready, v.numbers.fields_new, v.numbers.tags_new, v.numbers.tag_names, v.numbers.new, v.numbers.consents_saved], [true, ["참여 동기"], 1, ["with CTO 3기"], 2, 0]);

  // 3. 스티비: 구독일, 수신 거부한 사람의 파일이면 동의한 날을 묻지 않는다
  v = (await ask(STIBEE)).view;
  assert.deepEqual([v.file.stibee, shape(v)], [true, [["site", true], ["stibee_mail", true], ["no_date", true]]]);
  assert.equal(q(v, "no_date").options[0].label, "구독일을 동의한 날로 쓰기");
  assert.equal(column(v, "구독 해지 사유").to_label, "고객 메모");
  v = (await ask(STIBEE, { site: A, stibee_mail: "off" })).view;
  assert.deepEqual([shape(v), v.ready, v.numbers.mail_off], [[["site", true], ["stibee_mail", true]], true, 2]);
  assert.deepEqual([v.numbers.ad_mail, v.pending], [0, []], "수신 거부한 사람은 동의일이 있어도 광고 메일을 받지 않는다");
  // 구독 상태 열로 섞여 있으면 거부한 사람만 뺀다
  v = (await ask(csv([["이메일", "이메일 광고성 정보 수신 동의일", "수신거부"], ["on@x.co", "2026-03-01", "N"], ["off@x.co", "2026-03-01", "Y"]]), { site: A })).view;
  assert.deepEqual([v.numbers.ad_mail, v.numbers.mail_off, v.numbers.consents_saved], [1, 1, 2]);
  v = (await ask(STIBEE, { site: A, stibee_mail: "on", no_date: "join" })).view;
  assert.deepEqual([v.numbers.ad_mail, v.numbers.items_new, v.numbers.mail_off], [2, ["이메일 광고성 정보 수신"], 0]);

  // 약관과 동의가 꺼져 있으면 켤지 묻고, 켤 권한이 없으면 묻지 않고 알린다(번호 23)
  tables.workspaces[0].settings = {};
  v = (await ask(MEMBERS)).view;
  assert.deepEqual([shape(v).slice(0, 2), q(v, "enable_term").count, v.numbers.terms], [[["enable_term", true], ["site", true]], 5, null]);
  v = (await ask(MEMBERS, { site: A, enable_term: "skip" })).view;
  assert.deepEqual([shape(v), v.notices.map((x) => x.code), v.numbers.terms, v.numbers.consents_saved, v.ready], [[["enable_term", true], ["site", true]], ["consents_dropped"], 0, 0, true]);
  v = (await ask(MEMBERS, {}, { can: { term: true, settings: false } })).view;
  assert.deepEqual([shape(v), v.notices.map((x) => x.code)], [[["site", true]], ["term_off"]]);
  v = (await ask(MEMBERS, {}, { can: { term: false, settings: true } })).view;
  assert.deepEqual(v.notices.map((x) => x.code), ["no_term_permission"]);
  tables.workspaces[0].settings = { services: { term: true } };

  // 동의 열이 있어도 값이 모두 비면 묻지도 알리지도 않는다(고객 템플릿에 연락처만 적은 것)
  const BLANK = csv([["이름", "이메일", "광고 수신", "광고 수신 동의일", "이용약관 동의"], ["공", "blank@x.co", "", " ", ""]]);
  tables.workspaces[0].settings = {};
  for (const c of [can, { term: true, settings: false }, { term: false, settings: true }]) {
    v = (await ask(BLANK, { site: A }, { can: c })).view;
    assert.deepEqual([shape(v), v.notices, v.ready, v.numbers.consents_saved, v.numbers.terms], [[["site", true]], [], true, 0, 0]);
  }
  // 한 칸이라도 값이 있으면 묻는다
  v = (await ask(BLANK + "\r\n" + csv([["영", "one@x.co", "N", "", ""]]), { site: A })).view;
  assert.deepEqual(shape(v).map((x) => x[0]), ["enable_term", "site"]);
  tables.workspaces[0].settings = { services: { term: true } };

  // 문구 날짜의 두 오류(번호 20). 이미 있는 같은 문구는 오류가 아니다
  tables.consent_texts = [{ workspace_id: "w", item_id: TERMS_A, effective_on: "2026-03-01", body: "지금 문구", published_at: "2026-03-01", id: "t", version: "20260301-1", seq: 1 }];
  const dated = async (effective_on: string, body = "옛 문구", L: "ko" | "en" = "ko") => (await ask(MEMBERS, { site: A, ad_channel: "mail", no_date: "drop", terms: "text", terms_texts: [{ body, effective_on }] }, { L })).view;
  assert.equal((await dated("2026-03-01")).errors[0].text, "지금 쓰는 문구가 2026년 3월 1일부터예요. 그보다 앞선 날짜를 골라 주세요");
  assert.equal((await dated("2026-03-01", "옛 문구", "en")).errors[0].text, "The current text applies from March 1, 2026. Pick an earlier date");
  v = await dated("2999-01-01");
  assert.deepEqual([v.errors[0].code, v.errors[0].text, v.ready], ["terms_date_future", "오늘까지의 날짜를 골라 주세요", false]);
  assert.equal((await dated("2999-01-01", "x", "en")).errors[0].text, "Pick a date up to today");
  assert.deepEqual([(await dated("2026-03-01", "지금 문구")).errors, (await dated("2025-01-01")).errors, (await dated("2025-01-01")).numbers.texts_new], [[], [], 1]);
  assert.equal((await dated("2025-13-01")).errors[0].code, "terms_text_incomplete");
  tables.consent_texts = [];

  // 한도(번호 25)와 동의한 고객만
  tables.workspaces[0].plan_override = { contact_limit: 4 };
  const full = { site: A, ad_channel: "mail", no_date: "drop" };
  v = (await ask(MEMBERS, full)).view;
  assert.deepEqual(v.limit, { over: true, after: 5, max: 4, consented_only: null });
  // 다(c@x.co)의 이용약관 동의도 동의라서 광고 열만 남겨 본다
  const only = { ...full, columns: { "7": "extra" }, extra: { "이용약관동의": "skip" } };
  contactCount = 3;
  v = (await ask(MEMBERS, only)).view;
  assert.deepEqual([v.ready, v.limit.over, v.limit.consented_only], [false, true, { contacts: 3, after: 4 }]);
  const kept = await ask(MEMBERS, { ...only, consented_only: true });
  assert.deepEqual([kept.view.limit.over, kept.view.ready, kept.view.numbers.contacts, kept.view.numbers.new, kept.view.numbers.total_after], [false, true, 3, 1, 4]);
  assert.equal(kept.plan.chunks.flat().filter((o) => o.t !== "setup").length, 3, "계획도 그 고객만 남는다");
  tables.workspaces[0].plan_override = null; contactCount = 2;

  // 저장할 것이 없으면 참
  v = (await ask("email\r\nold@x.co", { site: A })).view;
  assert.deepEqual([v.nothing_to_save, v.ready, v.numbers.contacts, v.numbers.existing], [false, true, 1, 1], "사이트에 처음 잇는 것은 저장할 것이다");
  tables.contact_sites = [{ workspace_id: "w", contact_id: OLD, widget_id: A }];
  v = (await ask("email\r\nold@x.co", { site: A })).view;
  assert.deepEqual([v.nothing_to_save, v.ready, v.numbers.existing], [true, false, 1]);

  // 화면의 열 표(번호 13)와 찾은 정보, 광고 질문의 값
  const dv = (await ask(MEMBERS, { site: A })).view;
  assert.match(q(dv, "ad_channel").text, /^광고 수신에 Y로 적힌 \d+명은 무엇을 받기로 했나요\?$/);
  assert.deepEqual(dv.found, ["이름", "이메일", "휴대폰", "회원 번호", "가입일", "광고 수신", "이용약관"]);
  assert.deepEqual([column(dv, "마케팅수신").dest, column(dv, "마케팅수신").dests.map((d) => d.value)], ["ad", ["ad", "new", `field:${id(7)}`, `field:${id(8)}`, "memo", "skip"]]);
  const moved = (await ask(MEMBERS, { site: A, columns: { "5": "extra" }, extra: { "마케팅수신": "memo" } })).view;
  assert.deepEqual([column(moved, "마케팅수신").dest, moved.questions.some((x) => x.id === "extra:마케팅수신")], ["memo", false]);
  let fv = (await ask(FIELDS, { site: A })).view;
  assert.deepEqual([column(fv, "회사").dest, column(fv, "회사").dests.map((d) => d.value)], [`field:${id(7)}`, [`field:${id(7)}`, "memo", "skip"]]);
  fv = (await ask(FIELDS, { site: A, columns: { [column(fv, "회사").i]: "extra" }, extra: { "회사": "skip" } })).view;
  assert.deepEqual([column(fv, "회사").dest, fv.found.includes("회사"), fv.questions.some((x) => x.id === "extra:회사")], ["skip", false, false]);
  fv = (await ask(FIELDS, { site: A, extra: { "참여 동기": `field:${id(8)}` } })).view;
  assert.equal(column(fv, "참여 동기").dest, `field:${id(8)}`);

  // 일부만 가입일이 있으면 몇 명인지와 나머지를 적는다(번호 15)
  const half = (await ask(csv([["이름", "이메일", "가입일", "광고 수신", "광고 수신 동의일"], ["하", "j@x.co", "2025-01-01", "Y", ""], ["파", "k@x.co", "", "Y", ""]]), { site: A })).view;
  assert.equal(q(half, "no_date").options[0].hint, "2명 중 1명은 가입일이 있어요. 나머지는 동의를 빼고 가져와요");

  console.log("ok import ask");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
