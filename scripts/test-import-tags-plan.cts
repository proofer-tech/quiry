// 고객 가져오기 계획 시험(사이트, 태그, 추가 필드, 새 필드, 메모 붙이기, 미리보기 요약, 템플릿 머리줄). DB 불필요:
// 작은 가짜 PostgREST 서버(메모리)에 실제 import.ts 를 붙인다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-tags-plan.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const S1 = "11111111-1111-1111-1111-111111111111", S2 = "22222222-2222-2222-2222-222222222222";
const F_JOB = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", F_GRADE = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", T_OLD = "cccccccc-cccc-cccc-cccc-cccccccccccc", C1 = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const tables: Record<string, unknown[]> = {
  widgets: [{ id: S1, name: "with CTO", display_name: null, allowed_origins: ["https://www.withcto.com"] }, { id: S2, name: "다른 사이트", display_name: null, allowed_origins: [] }],
  contact_field_defs: [
    { id: F_JOB, name: "직책", kind: "text", options: null, position: 0, created_at: "2026-01-01", deleted_at: null },
    { id: F_GRADE, name: "등급", kind: "number", options: null, position: 1, created_at: "2026-01-02", deleted_at: null },
  ],
  contact_tags: [{ id: T_OLD, name: "기존", color: "sky", created_at: "2026-01-01" }],
  contact_tag_links: [{ contact_id: C1, tag_id: T_OLD }],
  contact_field_values: [{ contact_id: C1, field_id: F_JOB, value: "개발자" }],
  contact_sites: [],
  contact_identities: [{ contact_id: C1, kind: "email", value: "old@x.co" }],
  contacts: [{ id: C1, name: "박기존", memo: null, external_id: null }],
  workspaces: [{ id: "w", plan: "partner" }],
};
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"), t = u.pathname.split("/").pop()!;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(tables[t] ?? []));
});

(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const { buildPlan, isFail } = await import("../src/lib/import");
  const { readImport, templateCsv, isParseError } = await import("../src/lib/import-csv");

  const csv = [
    "이름,이메일,회차,회사,직책,참여 동기,태그,사이트,등급",
    "김하나,a@x.co,1회차,위드,CTO,배우고 싶어서,\"1회차, 박람회, 1회차\",,",
    "박기존,old@x.co,,,CEO,창업,기존,other.com,",
    "이둘,b@x.co,,,,,,,abc",
  ].join("\r\n");
  const p = await buildPlan("w", "contacts", csv, "ko", "t.csv", "Asia/Seoul", { site: S1, extra: { 회사: "memo", "참여 동기": "field" } });
  assert.ok(!isFail(p));
  const ops = p.chunks.flat();
  assert.equal(ops.length, 2, "틀린 숫자 줄은 건너뛴다");
  const [a, b] = ops as any[];
  assert.equal(a.t, "c_new");
  assert.deepEqual(a.tags, ["1회차", "박람회"], "태그는 쉼표로 나누고 같은 이름은 합친다");
  assert.deepEqual(a.fields, { [F_JOB]: "CTO", "n:참여 동기": "배우고 싶어서" }, "맞는 필드는 id, 새 필드는 n:이름");
  assert.deepEqual(a.sites, [S1], "사이트 열이 비면 파일 전체 사이트");
  assert.equal(a.memo, "회사: 위드", "메모에 붙이기");
  assert.equal(b.t, "c_upd");
  assert.equal(b.id, C1);
  assert.ok(!b.tags?.length, "이미 있는 태그는 더하지 않는다");
  assert.deepEqual(b.fields, { "n:참여 동기": "창업" }, "값이 있는 필드는 덮지 않는다");
  assert.ok(!b.sites?.length, "사이트 열 값을 못 찾으면 그 줄은 사이트에 잇지 않는다");
  assert.equal(p.skips.length, 1);
  assert.match(p.skips[0].reason, /등급/);
  const c = p.summary.contact!;
  assert.equal(c.new_tags, 2);
  assert.deepEqual(c.unmatched_cols, ["회차", "회사", "참여 동기"]);
  assert.deepEqual(c.site_missing, [{ row: 3, value: "other.com" }]);
  assert.equal(c.site, S1);
  const to = Object.fromEntries(c.cols.map((x) => [x.header, x.to]));
  assert.deepEqual(to, { 이름: "name", 이메일: "email", 회차: "skip", 회사: "memo_append", 직책: "field", "참여 동기": "new_field", 태그: "tags", 사이트: "site", 등급: "field" });

  // 사이트 열은 이름, 도메인 모두로 찾고 파일 전체 사이트보다 먼저다
  const p2 = await buildPlan("w", "contacts", "이름,이메일,사이트\r\n가,c@x.co,withcto.com\r\n나,d@x.co,다른 사이트\r\n", "ko", "t.csv", "Asia/Seoul", { site: S1 });
  assert.ok(!isFail(p2));
  assert.deepEqual((p2.chunks.flat() as any[]).map((o) => o.sites), [[S1], [S2]]);

  // 같은 파일을 다시 올려도(이미 반영된 값) 바뀌는 것이 없으면 c_same 이다
  tables.contact_tag_links.push();
  const p3 = await buildPlan("w", "contacts", "이름,이메일,태그,직책\r\n박기존,old@x.co,기존,개발자\r\n", "ko", "t.csv");
  assert.ok(!isFail(p3));
  assert.deepEqual(p3.chunks.flat().map((o) => o.t), ["c_same"]);
  assert.equal(p3.skips.length, 0);

  // 기본은 건너뛰기, 영어 머리글과 내보낸 파일의 끝 두 열 처리
  const p4 = await buildPlan("w", "contacts", "Name,Email,Tags,만든 시각,마지막 방문,Hobby\r\nx,e@x.co,vip,2026-01-01,2026-01-02,골프\r\n", "ko", "t.csv");
  assert.ok(!isFail(p4));
  assert.deepEqual(p4.summary.contact!.unmatched_cols, ["Hobby"]);
  assert.equal((p4.chunks.flat()[0] as any).fields === undefined || Object.keys((p4.chunks.flat()[0] as any).fields).length === 0, true);
  assert.deepEqual((p4.chunks.flat()[0] as any).tags, ["vip"]);

  // 템플릿: 머리줄에 사이트, 태그와 추가 필드 이름이 순서대로. 다시 읽어도 예시 줄은 건너뛴다
  // 동의일 열은 cols 에 없는 열이라 extras 에도 든다(계획은 role 이 extra 인 열만 묻는다)
  const tpl = templateCsv("contacts", "ko", ["직책", "등급"]);
  const head = tpl.replace(/^﻿/, "").split("\r\n")[0];
  assert.equal(head, "이름,이메일,휴대폰,회원 번호,메모,사이트,태그,발송 메일 받기,메일 끈 시각,동의 항목,동의 상태,동의 시각,문구 버전,이용약관 동의일,이메일 광고성 정보 수신 동의일,문자 광고성 정보 수신 동의일,직책,등급");
  const rd = readImport("contacts", tpl);
  assert.ok(!isParseError(rd) && rd.rows.length === 0 && rd.extras.map((e) => e.h).join() === "이용약관 동의일,이메일 광고성 정보 수신 동의일,문자 광고성 정보 수신 동의일,직책,등급");
  assert.equal(templateCsv("contacts", "en").replace(/^﻿/, "").split("\r\n")[0], "Name,Email,Phone,Member number,Memo,Site,Tags,Receive mail,Mail off at,Consent item,Consent status,Consent time,Text version,Terms consent date,Email marketing consent date,SMS marketing consent date");
  assert.equal(templateCsv("conversations", "ko", ["x"]).split("\r\n")[0].includes("x"), false, "대화 템플릿에는 필드 열이 없다");
  console.log("OK import tags plan");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
