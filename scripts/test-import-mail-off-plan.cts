// 고객 가져오기의 발송 메일 받기 열 시험(머리글 별칭, 값 읽기, 안 받음만 끄기, 이미 끈 고객 건너뛰기, 미리 보기 수, 템플릿). DB 불필요: 가짜 PostgREST 서버에 실제 import.ts 를 붙인다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-mail-off-plan.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const OFF_ID = "33333333-3333-3333-3333-333333333333";
const tables: Record<string, unknown[]> = {
  workspaces: [{ id: "w", plan: "partner" }],
  contact_identities: [{ id: "i1", workspace_id: "w", contact_id: OFF_ID, kind: "email", value: "off@x.co", verified_at: null }],
  contacts: [{ id: OFF_ID, workspace_id: "w", name: "이미끔", memo: null, external_id: null, merged_into: null, send_mail_off_at: "2025-01-01T00:00:00Z" }],
};
const srv = createServer((req, res) => {
  const t = new URL(req.url!, "http://x").pathname.split("/").pop()!;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(tables[t] ?? []));
});

(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const csvLib = await import("../src/lib/import-csv");
  const { buildPlan, isFail } = await import("../src/lib/import");
  // 내보내기 머리글은 그대로고 가져오기만 두 열을 더 읽는다
  assert.ok(!(csvLib.IMPORT_COLS.contacts as readonly string[]).includes("send_mail"));
  assert.ok(csvLib.CONTACT_IMPORT_COLS.includes("send_mail") && csvLib.CONTACT_IMPORT_COLS.includes("send_mail_off_at"));
  // 머리글 별칭
  for (const h of ["발송 메일 받기", "수신거부", "unsubscribed", "구독 상태", "Receive mail"]) {
    const f = csvLib.readImport("contacts", `이메일,${h}\r\na@x.co,안 받음`);
    assert.ok(!csvLib.isParseError(f), h);
    assert.equal(Object.keys(f.cols).includes("send_mail"), true, `${h} -> send_mail`);
  }
  // 값 읽기
  for (const v of ["안 받음", "수신거부", "unsubscribed"]) assert.equal(csvLib.readSendMail(v), "off", v);
  for (const v of ["받음", "구독 중", "subscribed"]) assert.equal(csvLib.readSendMail(v), "on", v);
  assert.equal(csvLib.readSendMail("  "), null);
  assert.equal(csvLib.readSendMail("글쎄"), "bad");
  // 템플릿
  const tpl = csvLib.templateCsv("contacts", "ko");
  assert.ok(tpl.includes("발송 메일 받기") && tpl.includes("메일 끈 시각"), "템플릿에 두 열");

  const csv = [
    "이름,이메일,발송 메일 받기,메일 끈 시각",
    "김하나,a@x.co,안 받음,2025-03-02 14:30",
    "이둘,b@x.co,수신거부,",
    "삼,c@x.co,받음,",
    "사,d@x.co,,",
    "오,e@x.co,글쎄,",
    "육,f@x.co,안 받음,어제",
    "이미끔,off@x.co,안 받음,2025-04-01",
  ].join("\r\n");
  const p = await buildPlan("w", "contacts", csv, "ko", "t.csv", "Asia/Seoul");
  assert.ok(!isFail(p));
  const ops = p.chunks.flat() as any[];
  const by = (e: string) => ops.find((o) => o.emails?.includes(e));
  assert.deepEqual(by("a@x.co").mail_off, { at: "2025-03-02T05:30:00.000Z" }, "시각은 워크스페이스 시간대로 읽는다");
  assert.deepEqual(by("b@x.co").mail_off, { at: null }, "시각이 없으면 반영 시각(null)");
  assert.equal(by("c@x.co").mail_off, undefined, "받음은 지금 값을 둔다");
  assert.equal(by("d@x.co").mail_off, undefined, "빈 칸은 지금 값을 둔다");
  assert.equal(by("e@x.co").mail_off, undefined, "못 읽는 값은 고객만 가져온다");
  assert.deepEqual(by("f@x.co").mail_off, { at: null }, "못 읽는 시각이어도 거부는 남는다");
  assert.equal(ops.filter((o) => o.t === "c_same").length, 1, "이미 끈 고객은 바뀌는 것이 없다");
  assert.deepEqual(p.unread?.map((u) => u.row), [6]);
  assert.deepEqual(p.skips.map((k) => [k.row, !!k.imported]), [[6, true]], "지금 화면의 목록에는 가져온 줄로 보인다");
  assert.equal(p.summary.contact?.mail_off, 3, "미리 보기: 안 받음으로 들어가는 사람");
  assert.deepEqual(p.summary.contact?.cols.filter((c) => c.header.includes("발송") || c.header.includes("끈")).map((c) => c.to), ["send_mail", "send_mail_off_at"]);
  // 이번에 끄는 고객의 광고 메일 동의는 이력으로만 센다. 전에 거부한 고객 수에는 처음 끄는 고객을 넣지 않는다
  tables.widgets = [{ id: "s", name: "s", display_name: null, allowed_origins: [] }];
  tables.workspaces = [{ id: "w", plan: "partner", settings: { services: { term: true } } }];
  const q = await buildPlan("w", "contacts", "이메일,이메일 광고성 정보 수신 동의일,문자 광고성 정보 수신 동의일,수신거부\r\nn@x.co,2025-01-01,2025-01-01,Y\r\noff@x.co,2025-01-01,,Y", "ko", "t.csv", "Asia/Seoul", { can: { term: true, settings: false } });
  assert.ok(!isFail(q));
  const qo = q.chunks.flat() as any[];
  assert.deepEqual(qo.find((o) => o.emails?.includes("n@x.co")).consents.map((c: any) => !!c.history_only), [true, false], "광고 메일만");
  assert.deepEqual(qo.find((o) => o.id === OFF_ID).consents.map((c: any) => !!c.history_only), [true]);
  assert.equal(q.consent!.opted_out, 1, "전에 끈 고객만");
  // 받음이 아닌 줄은 메일 끈 시각 칸으로 정한다
  const rules = [
    "이메일,발송 메일 받기,메일 끈 시각",
    "on@x.co,받음,2025-03-02",
    "blank@x.co,,2025-03-02",
    "bad@x.co,글쎄,2025-03-02",
    "text@x.co,,어제",
    "future@x.co,,2999-01-01",
    "badfill@x.co,글쎄,-",
    ...["-", "없음", "해당 없음", "N/A", "null", "0000-00-00", "N", "아니오", "미동의", "0"].map((v, i) => `fill${i}@x.co,,${v}`),
  ].join("\r\n");
  const r = await buildPlan("w", "contacts", rules, "ko", "t.csv", "Asia/Seoul");
  assert.ok(!isFail(r));
  const off = Object.fromEntries((r.chunks.flat() as any[]).flatMap((o) => (o.mail_off ? [[o.emails[0], o.mail_off.at]] : [])));
  assert.deepEqual(off, { "blank@x.co": "2025-03-01T15:00:00.000Z", "bad@x.co": "2025-03-01T15:00:00.000Z", "text@x.co": null, "future@x.co": null }, "받음과 자리 채움 값은 끄지 않는다");
  assert.deepEqual(r.unread?.map((u) => u.row), [7], "날짜로 끈 모르는 값에는 이유가 없다");
  // send_mail 열이 없는 파일
  const only = await buildPlan("w", "contacts", "이메일,수신거부일\r\nn@x.co,2025-03-02", "ko", "t.csv", "Asia/Seoul");
  assert.ok(!isFail(only));
  assert.deepEqual((only.chunks.flat()[0] as any).mail_off, { at: "2025-03-01T15:00:00.000Z" });
  assert.equal(only.summary.contact?.mail_off, 1);
  // 스티비 파일: 창에서 구독 중을 고르면 날짜가 있어도 켜 둔다
  const stibee = "이메일 주소,구독일,마지막 업데이트일,광고성 정보 수신 동의,광고성 정보 수신 동의일,수신거부일\r\ns@x.co,2025-01-01,2025-02-01,N,,2025-03-02";
  assert.ok((csvLib.readImport("contacts", stibee) as any).stibee, "스티비 파일로 읽는다");
  for (const [mail, n] of [["on", 0], [null, 1]] as const) {
    const s = await buildPlan("w", "contacts", stibee, "ko", "t.csv", "Asia/Seoul", { mail });
    assert.ok(!isFail(s));
    assert.equal((s.chunks.flat() as any[]).filter((o) => o.mail_off).length, n, `stibee ${mail}`);
  }
  console.log("ok import mail off plan");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
