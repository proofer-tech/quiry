// 고객 가져오기의 과거 동의 열 시험(정상, 미래 시각 거절, 행별 사유, 항목과 버전 확인). DB 불필요: 가짜 PostgREST 서버에 실제 import.ts 를 붙인다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-consent-plan.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const I_EMAIL = "11111111-1111-1111-1111-111111111111", T1 = "22222222-2222-2222-2222-222222222222";
const tables: Record<string, unknown[]> = {
  consent_items: [{ id: I_EMAIL, name: "이메일 광고성 정보 수신" }],
  consent_texts: [{ id: T1, item_id: I_EMAIL, version: "20250101-1", effective_on: "2025-01-01", seq: 1 }],
  workspaces: [{ id: "w", plan: "partner" }],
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
  const p = await buildPlan("w", "contacts", csv, "ko", "t.csv", "Asia/Seoul");
  assert.ok(!isFail(p));
  const ops = p.chunks.flat() as any[];
  assert.equal(ops.length, 3, "정상 두 줄과 동의 열이 빈 줄만 처리한다");
  const a = ops.find((o) => o.emails.includes("a@x.co")), b = ops.find((o) => o.emails.includes("b@x.co"));
  assert.deepEqual(a.consents, [{ item_id: I_EMAIL, kind: "granted", at: "2025-03-02T05:30:00.000Z", text_id: T1 }], "워크스페이스 시간대로 읽어 UTC 로 둔다");
  assert.deepEqual(b.consents, [{ item_id: I_EMAIL, kind: "withdrawn", at: "2025-03-31T15:00:00.000Z", text_id: null }]);
  const why = new Map(p.skips.map((s) => [s.row, s.reason]));
  assert.equal(p.skips.length, 5, "나머지 행은 건너뛰고 사유를 남긴다");
  assert.match(why.get(4)!, /지금보다 뒤/, "미래 시각 행은 거절한다");
  assert.match(why.get(5)!, /찾을 수 없/);
  assert.match(why.get(6)!, /20990101-9/);
  assert.match(why.get(7)!, /동의나 철회/);
  assert.match(why.get(8)!, /함께 있어야/);
  assert.equal(p.summary.contact?.consents, 2);
  console.log("ok import consent plan");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
