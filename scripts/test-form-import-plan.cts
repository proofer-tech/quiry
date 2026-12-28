// 설문 응답 가져오기 시험(템플릿, 줄 검사, 한도, 권한, 미리 보기 -> 반영 -> 되돌리기 라우트). DB 불필요:
// 작은 가짜 PostgREST+Storage 서버(메모리)에 실제 import.ts, import route 를 붙이고 로그인(console-auth)만 대신한다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-import-plan.cts   (.cts: require.cache 로 console-auth 를 바꾸려고 CJS 로 돈다)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const FORM = "11111111-1111-1111-1111-111111111111", SITE = "22222222-2222-2222-2222-222222222222", IMP = "33333333-3333-3333-3333-333333333333";
const QS = [
  { key: "name", kind: "name", label: "이름", required: true, hidden: false, options: [] },
  { key: "email", kind: "email", label: "이메일", required: true, hidden: false, options: [] },
  { key: "phone", kind: "phone", label: "휴대폰", required: false, hidden: false, options: [] },
  { key: "grade", kind: "single_choice", label: "만족도", required: false, hidden: false, options: ["좋음", "보통"] },
  { key: "tags", kind: "multi_choice", label: "관심사", required: false, hidden: false, options: ["x", "y", "z"] },
  { key: "note", kind: "short_text", label: "메모", required: false, hidden: false, options: [] },
];
const store = new Map<string, Buffer>(), rpcs: { fn: string; args: Record<string, unknown> }[] = [];
let formExists = true;
let stored: { answers: Record<string, unknown>; submitted_at: string; import_no_time: boolean }[] = [];
const srv = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks), u = new URL(req.url!, "http://x"), p = decodeURIComponent(u.pathname);
    const json = (v: unknown, st = 200) => { res.statusCode = st; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    const one = (req.headers.accept ?? "").includes("pgrst.object");
    const rows = (a: unknown[]) => json(one ? a[0] ?? null : a);
    if (p.startsWith("/storage/v1/object/")) {
      const key = p.replace("/storage/v1/object/", "");
      if (req.method === "POST") { store.set(key, raw); return json({ Key: key }); }
      if (req.method === "DELETE") { for (const k of (JSON.parse(raw.toString()).prefixes ?? []) as string[]) store.delete(`attachments/${k}`); return json([]); }
      const b = store.get(key);
      if (!b) return json({ error: "not_found" }, 404);
      res.end(b); return;
    }
    if (p.includes("/rpc/")) {
      const fn = p.split("/rpc/")[1], args = raw.length ? JSON.parse(raw.toString()) : {};
      rpcs.push({ fn, args });
      return json(fn === "cmd_import_begin" ? IMP : fn === "cmd_import_finish" ? { responses: 2, skipped: 5 } : fn === "cmd_import_undo" ? { removed_contacts: 1 } : fn === "cmd_import_chunk" ? {} : null);
    }
    const t = p.split("/").pop();
    if (req.method !== "GET") return json(null);
    if (t === "forms") return rows(formExists ? [{ id: FORM, widget_id: SITE }] : []);
    if (t === "form_questions") return rows(QS);
    if (t === "form_responses") return rows(u.searchParams.get("offset") === "0" || !u.searchParams.get("offset") ? stored : []);
    if (t === "workspaces") return rows([{ id: "w", plan: "pro", widget_locale: "ko", business_hours: null }]);
    if (t === "imports") return rows(req.url!.includes("plan_token=eq.") ? [] : [{ id: IMP, kind: "form_responses", form_id: FORM, status: "applied", counts: {}, created_at: new Date().toISOString(), applied_at: new Date().toISOString() }]);
    rows([]);
  });
});
(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";

  // 로그인 대역: 지금 계정의 권한 키만 판정한다(사이트 범위는 통과)
  let keys = ["form.manage"];
  const authPath = require.resolve("../src/lib/console-auth.ts");
  class Forbidden extends Error { constructor(public key: string) { super(`forbidden:${key}`); } }
  const ctxNow = () => ({ account: { id: "a" }, locale: "ko", workspace: { id: "w", slug: "acme", deleted_at: null }, isOwner: false, permissions: new Set(keys), can: (k: string) => keys.includes(k) });
  require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: {
    Forbidden, requireAccount: async () => ctxNow(),
    assertCan: (c: { can: (k: string) => boolean }, k: string) => { if (!c.can(k)) throw new Forbidden(k); },
    canSite: async (c: { can: (k: string) => boolean }, k: string) => c.can(k),
    assertCanSite: async (c: { can: (k: string) => boolean }, k: string) => { if (!c.can(k)) throw new Forbidden(k); },
  } } as never;

  const imp = require("../src/lib/import.ts");
  const route = require("../src/app/api/console/[ws]/import/route.ts");
  const csv = require("../src/lib/import-csv.ts");
  const L = (qs = QS) => qs as never;

  // 1) 템플릿: 한글은 질문 이름, 영어는 키 머리글. 예시 두 줄은 "(예시)"/"(Example)" 로 시작한다
  const lines = (s: string) => s.replace(/^﻿/, "").trim().split("\r\n");
  const ko = lines(imp.formTemplateCsv(L(), "ko")), en = lines(imp.formTemplateCsv(L(), "en"));
  assert.equal(ko[0], "제출 시각,이름,이메일,휴대폰,만족도,관심사,메모");
  assert.equal(en[0], "Submitted at,name,email,phone,grade,tags,note");
  assert.equal(ko.length, 3); assert.equal(en.length, 3);
  assert.ok(ko[1].startsWith("(예시) 2026-11-27") && ko[2].startsWith("(예시) 2026-11-28"));
  assert.ok(en[1].startsWith("(Example) 2026-11-27"));
  assert.ok(ko[1].includes("좋음") && ko[2].includes("보통") && ko[2].includes("x|y"), "선택지 이름 그대로, 여러 개는 |");

  // 2) 줄 검사: 한글 머리글(+ 모르는 열 foo, 예시 줄). 앞 둘은 정상, 이어 필수 누락, 이메일, 휴대폰, 시각, 선택지, 여러 선택지 오류와 정상
  const head = "제출 시각,이름,이메일,휴대폰,만족도,관심사,메모,foo";
  const body = [
    head,
    "(예시) 2026-11-27 13:52,김하나,hana@example.com,010-1234-5678,좋음,x|y,예시,",
    "2026-11-20 10:00,철수,a@example.com,010-1111-2222,좋음,x|y,안녕,무시",
    ",영희,b@example.com,,보통,,,",
    "2026-11-20 10:00,,c@example.com,,,,,",
    "2026-11-20 10:00,민수,not-mail,,,,,",
    "2026-11-20 10:00,민수,d@example.com,010-12,,,,",
    "2026-13-45 10:00,민수,e@example.com,,,,,",
    "2026-11-20 10:00,민수,f@example.com,,최고,,,",
    "2026-11-20 10:00,민수,g@example.com,,,x|q,,",
  ].join("\r\n");
  const plan = await imp.buildFormPlan("w", FORM, body, "ko", "r.csv", "Asia/Seoul");
  assert.ok(!imp.isFail(plan), JSON.stringify(plan));
  assert.equal(plan.summary.responses, 2); assert.equal(plan.summary.rows, 8); assert.equal(plan.summary.skipped, 6);
  const why = plan.skips.map((s: { row: number; reason: string }) => `${s.row}:${s.reason}`);
  assert.deepEqual(plan.skips.map((s: { row: number }) => s.row), [5, 6, 7, 8, 9, 10]); // 머리글 1, 예시 줄 2
  assert.match(why[0], /이름 답이 비어/); assert.match(why[1], /이메일/); assert.match(why[2], /휴대폰/); assert.match(why[3], /제출 시각/); assert.match(why[4], /만족도.*최고/); assert.match(why[5], /관심사.*q/);
  assert.match(why[1] + why[5], /.+/);
  const resp = plan.chunks.flat().filter((o: { t: string }) => o.t === "resp");
  assert.equal(resp[0].submitted_at, "2026-11-20T01:00:00.000Z");
  assert.deepEqual(resp[0].answers.tags, ["x", "y"]); assert.equal(resp[0].answers.foo, undefined);
  assert.ok(Math.abs(Date.parse(resp[1].submitted_at) - Date.now()) < 60_000, "시각을 비우면 가져온 시각");
  assert.equal(plan.chunks.flat().filter((o: { t: string }) => o.t === "c_new").length, 2);
  const sk = imp.skipsCsv(plan, "ko");
  assert.ok(sk.includes("건너뛴 이유") && sk.includes("not-mail") && sk.includes("2026-13-45"), "건너뛴 줄 CSV");

  // 2-1) 맞춘 열과 첫 응답: foo 는 질문에 없어 건너뛰고, 첫 응답은 첫 성공 줄(철수)이며 이름 질문은 답 목록에서 뺀다
  const fc = plan.summary.form_cols, fr = plan.summary.first_resp;
  assert.deepEqual(fc, { mapped: ["이름", "이메일", "휴대폰", "만족도", "관심사", "메모"], unmapped: ["foo"], time: true });
  assert.equal(fr.at, "11월 20일 10:00"); assert.equal(fr.name, "철수");
  assert.deepEqual(fr.answers.map((a: { label: string; value: string }) => `${a.label}=${a.value}`), ["이메일=a@example.com", "휴대폰=010-1111-2222", "만족도=좋음", "관심사=x, y", "메모=안녕"]);

  // 2-2) 첫 응답의 열마다 파일의 열, 답변, 들어가는 곳
  assert.deepEqual(plan.summary.first_row.map((c: { header: string; value: string; to: string; to_label: string }) => `${c.header}=${c.value}>${c.to}:${c.to_label}`),
    ["제출 시각=2026. 11. 20. 10:00>submitted:제출", "이름=철수>question:이름", "이메일=a@example.com>question:이메일", "휴대폰=010-1111-2222>question:휴대폰", "만족도=좋음>question:만족도", "관심사=x|y>question:관심사", "메모=안녕>question:메모", "foo=무시>skip:가져오지 않음"]);

  // 2-3) 이미 가져온 응답: 시각과 답이 모두 같으면 줄 수만큼만 거른다. 시각이 빈 줄은 시각 없이 저장한 응답과 답만 견준다
  const two = "제출 시각,이름,이메일\r\n2026-11-20 10:00,A,a@example.com\r\n2026-11-20 10:00,A,a@example.com\r\n,B,b@example.com\r\n";
  const p1 = await imp.buildFormPlan("w", FORM, two, "ko", "", "Asia/Seoul");
  assert.equal(p1.summary.responses, 3); assert.equal(p1.summary.existing_responses, 0);
  const made = p1.chunks.flat().filter((o: { t: string }) => o.t === "resp");
  assert.deepEqual(made.map((o: { no_time?: boolean }) => !!o.no_time), [false, false, true]);
  stored = made.map((o: { answers: Record<string, unknown>; submitted_at: string; no_time?: boolean }) => ({ answers: o.answers, submitted_at: o.submitted_at.replace(".000Z", "+00:00"), import_no_time: !!o.no_time }));
  const p2 = await imp.buildFormPlan("w", FORM, two, "ko", "", "Asia/Seoul");
  assert.deepEqual([p2.summary.responses, p2.summary.existing_responses, p2.summary.contacts_created, p2.chunks.length], [0, 3, 0, 0]);
  const p3 = await imp.buildFormPlan("w", FORM, two + "2026-11-20 10:00,A,A@Example.com\r\n", "ko", "", "Asia/Seoul");
  assert.deepEqual([p3.summary.responses, p3.summary.existing_responses], [1, 3], "똑같은 줄 셋이면 하나만 더");
  const p4 = await imp.buildFormPlan("w", FORM, "제출 시각,이름,이메일\r\n2026-11-20 10:01,A,a@example.com\r\n,A,a@example.com\r\n2026-11-20 10:00,B,b@example.com\r\n", "ko", "", "Asia/Seoul");
  assert.deepEqual([p4.summary.responses, p4.summary.existing_responses], [3, 0], "시각이 다르거나 저장한 쪽의 시각 유무가 다르면 새 응답");
  stored = [];

  // 3) 영어 머리글(키, 순서 뒤섞임)도 받는다
  const en2 = await imp.buildFormPlan("w", FORM, "email,Submitted at,name\r\nz@example.com,2026-11-20 10:00,Zed\r\n", "en", "", "Asia/Seoul");
  assert.equal(en2.summary.responses, 1);
  const noreq = await imp.buildFormPlan("w", FORM, "메모\r\nhi\r\n", "ko", "", "Asia/Seoul"); // 필수 질문 열이 없다
  assert.equal(noreq.error, "missingColumn");

  // 4) 한도: 5,001줄, 10MB 초과
  const big = ["이름,이메일", ...Array.from({ length: 5001 }, (_, i) => `n,u${i}@example.com`)].join("\n");
  const over = await imp.buildFormPlan("w", FORM, big, "ko", "", "Asia/Seoul");
  assert.equal(over.error, "tooManyRows"); assert.equal(csv.IMPORT_LIMITS.responses, 5000);
  const ok5000 = await imp.buildFormPlan("w", FORM, ["이름,이메일", ...Array.from({ length: 5000 }, (_, i) => `n,u${i}@example.com`)].join("\n"), "ko", "", "Asia/Seoul");
  assert.equal(ok5000.summary.responses, 5000);

  // 5) 라우트
  const call = (m: string, qs: string, b?: BodyInit | object) => {
    const init: RequestInit = { method: m };
    if (b !== undefined) init.body = b instanceof Buffer || typeof b === "string" ? (b as BodyInit) : JSON.stringify(b);
    const req = new Request(`http://x/api/console/acme/import?${qs}`, init);
    return (m === "GET" ? route.GET : route.POST)(req, { params: Promise.resolve({ ws: "acme" }) }) as Promise<Response>;
  };
  const F = `form_id=${FORM}`;
  keys = [];
  assert.equal((await call("GET", `template=form_responses&${F}`)).status, 403, "form.manage 없으면 템플릿 거절");
  assert.equal((await call("POST", `action=preview&kind=form_responses&${F}`, "x")).status, 403, "form.manage 없으면 미리 보기 거절");
  keys = ["form.manage"];
  assert.equal((await call("POST", "action=preview&kind=form_responses", "x")).status, 404, "form_id 없음");
  formExists = false; assert.equal((await call("GET", `template=form_responses&${F}`)).status, 404, "다른 워크스페이스 설문"); formExists = true;
  const tpl = await call("GET", `template=form_responses&${F}`);
  assert.equal(tpl.status, 200); assert.ok((await tpl.text()).includes("제출 시각,이름,이메일"));
  assert.equal((await call("POST", `action=preview&kind=form_responses&${F}`, Buffer.alloc(10 * 1024 * 1024 + 1, 97))).status, 413, "10MB 초과");
  assert.equal((await call("POST", `action=preview&kind=form_responses&${F}`, big)).status, 422, "5,001줄 초과");

  const pv = await call("POST", `action=preview&kind=form_responses&${F}&name=r.csv`, body);
  assert.equal(pv.status, 200);
  const pj = (await pv.json()) as { token: string; summary: { responses: number; skipped: number }; chunks: number };
  assert.equal(pj.summary.responses, 2); assert.equal(pj.summary.skipped, 6); assert.equal(pj.chunks, 1);
  assert.ok(rpcs.some((r) => r.fn === "emit_event" && r.args.p_type === "import.previewed"), "import.previewed");
  assert.ok(!rpcs.some((r) => r.fn === "cmd_import_begin"), "미리 보기는 쓰지 않는다");
  const sc = await call("GET", `skips=${pj.token}`);
  assert.equal(sc.status, 200); assert.ok((await sc.text()).includes("건너뛴 이유"));

  const ap = await call("POST", "action=apply", { token: pj.token, n: 0 });
  assert.equal(ap.status, 200);
  const begin = rpcs.find((r) => r.fn === "cmd_import_begin")!, chunk = rpcs.find((r) => r.fn === "cmd_import_chunk")!;
  assert.equal(begin.args.p_kind, "form_responses"); assert.equal(begin.args.p_form, FORM);
  assert.equal((chunk.args.p_ops as { t: string }[]).filter((o) => o.t === "resp").length, 2);
  assert.ok(rpcs.some((r) => r.fn === "cmd_import_finish" && r.args.p_skipped === 6));
  assert.equal(((await ap.json()) as { done: boolean }).done, true);
  assert.equal((await call("GET", `skips=${pj.token}`)).status, 410, "반영 뒤 계획은 지워진다");

  const un = await call("POST", "action=undo", { import_id: IMP });
  assert.equal(un.status, 200); assert.ok(rpcs.some((r) => r.fn === "cmd_import_undo" && r.args.p_import === IMP));
  keys = [];
  assert.equal((await call("POST", "action=undo", { import_id: IMP })).status, 403, "form.manage 없으면 되돌리기 거절");

  // NFD(macOS) 머리글과 값도 NFC 와 같은 계획이 나온다
  {
    const { readQuestionPlan } = require("../src/lib/import-csv.ts");
    const csv = "질문,유형,키,필수,선택지,안내 문구,숨김\n휴대폰,휴대폰,,예,,,\n";
    assert.deepEqual(readQuestionPlan(csv.normalize("NFD")), readQuestionPlan(csv.normalize("NFC")), "NFD == NFC");
    const q = readQuestionPlan(csv.normalize("NFD")).questions[0];
    assert.equal(q.kind, "phone"); assert.equal(q.required, true);
  }

  srv.close();
  console.log("test-form-import-plan ok");
})().catch((e) => { console.error(e); process.exit(1); });
