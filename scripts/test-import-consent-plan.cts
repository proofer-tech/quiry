// 고객 가져오기의 과거 동의 열 시험(정상, 미래 시각과 모르는 값은 동의만 빼기, 행별 사유, 항목과 버전 확인). DB 불필요: 가짜 PostgREST 서버에 실제 import.ts 를 붙인다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-consent-plan.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const I_EMAIL = "11111111-1111-1111-1111-111111111111", T1 = "22222222-2222-2222-2222-222222222222", SITE = "33333333-3333-3333-3333-333333333333";
const tables: Record<string, unknown[]> = {
  consent_items: [{ id: I_EMAIL, name: "이메일 광고성 정보 수신", template_key: "marketing_email", widget_id: SITE }],
  widgets: [{ id: SITE, name: "s", display_name: null, allowed_origins: [] }],
  consent_texts: [{ id: T1, item_id: I_EMAIL, version: "20250101-1", effective_on: "2025-01-01", seq: 1, body: "b" }],
  workspaces: [{ id: "w", plan: "partner", settings: { services: { term: true } } }],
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
  const { buildPlan, isFail } = await import("../src/lib/import");
  const future = new Date(Date.now() + 86400_000 * 30).toISOString().slice(0, 10);
  const csv = [
    "이름,이메일,동의 항목,동의 상태,동의 시각,문구 버전",
    "김하나,a@x.co,이메일 광고성 정보 수신,동의,2025-03-02 14:30,20250101-1",
    "이둘,b@x.co,이메일 광고성 정보 수신,철회,2025-04-01,",
    `미래,c@x.co,이메일 광고성 정보 수신,동의,${future} 10:00,`,
    "없는항목,d@x.co,없는 항목,동의,2025-03-02 14:30,",
    "버전없음,e@x.co,이메일 광고성 정보 수신,동의,2025-03-02 14:30,20990101-9",
    "상태오류,f@x.co,이메일 광고성 정보 수신,글쎄,2025-03-02 14:30,",
    "일부만,g@x.co,이메일 광고성 정보 수신,,,",
    "동의없음,h@x.co,,,,",
  ].join("\r\n");
  const p = await buildPlan("w", "contacts", csv, "ko", "t.csv", "Asia/Seoul", { can: { term: true, settings: false } });
  assert.ok(!isFail(p));
  assert.equal((p.chunks[0][0] as any).t, "setup", "없는 항목은 만들 목록에 있다");
  assert.deepEqual(p.consent!.items_new, ["없는 항목"]);
  const ops = (p.chunks.flat() as any[]).filter((o) => o.t !== "setup");
  assert.equal(ops.length, 8, "동의를 뺀 줄도 고객은 가져온다");
  const of = (e: string) => ops.find((o) => o.emails.includes(e))?.consents ?? [];
  assert.deepEqual(of("a@x.co"), [{ item_id: I_EMAIL, kind: "granted", at: "2025-03-02T05:30:00.000Z", text_id: T1, meta: { date_column: "동의 시각" } }], "워크스페이스 시간대로 읽어 UTC 로 둔다");
  assert.deepEqual(of("b@x.co"), [{ item_id: I_EMAIL, kind: "withdrawn", at: "2025-03-31T15:00:00.000Z", text_id: null, meta: { date_column: "동의 시각" } }]);
  assert.equal(of("d@x.co")[0].item_ref, (p.chunks[0][0] as any).items[0].ref);
  assert.deepEqual([of("e@x.co")[0].text_id, of("e@x.co")[0].meta.version_name], [null, "20990101-9"], "없는 버전 이름은 증빙에 남고 버전 모름이다");
  for (const e of ["c@x.co", "f@x.co", "g@x.co", "h@x.co"]) assert.equal(of(e).length, 0, e);
  const why = new Map(p.consent!.no_consent.map((s) => [s.row, s.reason]));
  assert.deepEqual([...why.keys()], [4, 7]);
  assert.match(why.get(4)!, /지금보다 뒤/, "미래 시각은 동의만 뺀다");
  assert.match(why.get(7)!, /동의나 철회/);
  assert.deepEqual(p.skips.map((k) => [k.row, k.imported]), [[4, true], [7, true]], "지금 화면의 목록에도 이유가 있다");
  assert.equal(p.summary.contact?.consents, 4);
  console.log("ok import consent plan");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
