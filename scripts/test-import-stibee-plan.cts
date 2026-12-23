// 스티비 구독자 파일 판정과 열 맞춤, 파일 전체 구독 상태 시험. DB 불필요: 가짜 PostgREST 서버에 실제 import.ts 를 붙인다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-stibee-plan.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const srv = createServer((_req, res) => { res.setHeader("content-type", "application/json"); res.end("[]"); });
(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const csvLib = await import("../src/lib/import-csv");
  const { buildPlan, isFail } = await import("../src/lib/import");
  const H = "이메일 주소,이름,회사,그룹,광고성 정보 수신 동의,광고성 정보 수신동의일,구독 해지 사유,추가 경로,구독일,마지막 업데이트일";
  const csv = [H, "a@x.co,김하나,회사A,\"뉴스레터,얼리버드\",동의,2025-01-01,,폼,2024-01-01,2025-03-02 14:30", "b@x.co,이둘,,,,,너무 많아요,폼,2024-01-02,2025-04-01 09:00"].join("\r\n");
  // 판정: 두 광고 열이 함께 있어야 한다
  const f = csvLib.readImport("contacts", csv);
  assert.ok(!csvLib.isParseError(f) && f.stibee, "스티비 판정");
  assert.equal(f.cols.email, 0); assert.equal(f.cols.name, 1); assert.equal(f.cols.tags, 3);
  assert.deepEqual(f.extras.map((e) => e.h), ["회사", "구독 해지 사유"], "건너뛸 열은 추가 열에서 빠진다");
  const g = csvLib.readImport("contacts", "이메일 주소,이메일,광고성 정보 수신 동의\r\na@x.co,a@x.co,동의");
  assert.ok(!csvLib.isParseError(g) && !g.stibee, "수신동의일이 없으면 스티비가 아니다");
  // 맞춤과 전체 구독 상태
  const on = await buildPlan("w", "contacts", csv, "ko", "t.csv", "Asia/Seoul", { extraDefault: "field" });
  assert.ok(!isFail(on));
  const c = on.summary.contact!;
  const to = (h: string) => c.cols.find((x) => x.header === h)?.to;
  assert.equal(to("이메일 주소"), "email"); assert.equal(to("그룹"), "tags"); assert.equal(to("구독 해지 사유"), "memo_append");
  assert.equal(to("회사"), "new_field");
  for (const h of ["추가 경로", "구독일", "마지막 업데이트일"]) assert.equal(to(h), "skip", h);
  assert.deepEqual(c.stibee, { mail: null, ask: true });
  const opsOn = on.chunks.flat() as any[];
  assert.deepEqual(opsOn.find((o) => o.emails?.includes("a@x.co")).tags, ["뉴스레터", "얼리버드"]);
  assert.ok(opsOn.every((o) => !o.mail_off), "구독 중이면 끄지 않는다");
  const off = await buildPlan("w", "contacts", csv, "ko", "t.csv", "Asia/Seoul", { mail: "off" });
  assert.ok(!isFail(off));
  const ops = off.chunks.flat() as any[];
  assert.deepEqual(ops.find((o) => o.emails?.includes("a@x.co")).mail_off, { at: "2025-03-02T05:30:00.000Z" }, "마지막 업데이트일이 시각");
  assert.deepEqual(ops.find((o) => o.emails?.includes("b@x.co")).mail_off, { at: "2025-04-01T00:00:00.000Z" });
  assert.equal(off.summary.contact!.mail_off, 2);
  assert.ok(ops.find((o) => o.emails?.includes("b@x.co")).memo.includes("구독 해지 사유: 너무 많아요"), "해지 사유는 메모");
  // 구독 상태 열이 있으면 선택 없이 줄마다 그 값을 쓴다
  const col = [H + ",구독 상태", "a@x.co,김,,,,,,,,2025-03-02 14:30,수신거부", "b@x.co,이,,,,,,,,2025-04-01 09:00,구독"].join("\r\n");
  const p = await buildPlan("w", "contacts", col, "ko", "t.csv", "Asia/Seoul", { mail: "off" });
  assert.ok(!isFail(p));
  assert.equal(p.summary.contact!.stibee!.ask, false);
  const po = p.chunks.flat() as any[];
  assert.ok(po.find((o) => o.emails?.includes("a@x.co")).mail_off && !po.find((o) => o.emails?.includes("b@x.co")).mail_off);
  console.log("ok");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
