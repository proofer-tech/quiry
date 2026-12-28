// 지난 발송 가져오기의 파일 읽기와 계획 시험. DB 불필요.
// 실행: npx -y tsx scripts/test-import-send.ts
import assert from "node:assert/strict";
import { planSendImport, sendTemplateCsv, type SendPlan } from "../src/lib/import-send";
import { toCsv } from "../src/lib/import-csv";
import { pastDay } from "../src/app/send/fmt";

const now = new Date("2026-12-28T09:00:00+09:00");
const HEAD = ["제목", "보낸 날", "받은 사람 수", "열람률", "클릭률"];
const plan = (rows: unknown[][], head: string[] = HEAD, existing: { subject: string; sent_at: string }[] = []): SendPlan => {
  const p = planSendImport(toCsv([head, ...rows]), { L: "ko", now, existing });
  if ("error" in p) throw new Error(p.message);
  return p;
};
const rates = (p: SendPlan) => p.rows.map((r) => [r.open_rate, r.click_rate]);
const reasons = (p: SendPlan) => p.skips.map((s) => s.reason);

// 템플릿: 예시 줄은 건너뛰어 빈 파일이다. 채우면 읽힌다
for (const L of ["ko", "en"] as const) {
  const csv = sendTemplateCsv(L);
  assert.ok(csv.startsWith("﻿"));
  assert.equal((planSendImport(csv, { L, now }) as { error: string }).error, "empty");
  const p = planSendImport(csv + "A,2026-11-20,10,44%,9%\r\n", { L, now }) as SendPlan;
  assert.deepEqual([p.count, p.skips.length, rates(p)], [1, 0, [[44, 9]]]);
}

// 선택 열이 모두 빈 파일(열 자체가 없어도 같다)
for (const p of [plan([["A", "2026-11-20", "", "", ""], ["B", "2025. 3. 2.", "-", "-", ""]]), plan([["A", "2026-11-20"], ["B", "2025. 3. 2."]], ["제목", "보낸 날"])]) {
  assert.deepEqual(p.rows.map((r) => [r.recipients, r.open_rate, r.click_rate]), [[null, null, null], [null, null, null]]);
  assert.deepEqual([p.count, p.avg_open_rate, p.period, p.from, p.to], [2, null, "2025. 3. - 2026. 11.", "2025-03-02", "2026-11-20"]);
  assert.equal(p.rows[0].sent_at, "2026-11-20T03:00:00.000Z", "시각이 없으면 한국 정오");
  assert.equal(p.rows[0].time, null);
}

// 비율 표기가 섞인 파일: % 나 1 보다 큰 값이 하나라도 있으면 곱하지 않는다
assert.deepEqual(rates(plan([["A", "2026-01-01", "", "44%", "9"], ["B", "2026-01-02", "", "44", "0.5"], ["C", "2026-01-03", "", "0.44", "0.09%"]])), [[44, 9], [44, 0.5], [0.44, 0.09]]);
assert.deepEqual(rates(plan([["A", "2026-01-01", "", "0.44", "0.09"], ["B", "2026-01-02", "", "1", "0.5%"], ["C", "2026-01-03", "", "", ""]])), [[44, 9], [100, 0.5], [null, null]]);
assert.deepEqual(rates(plan([["A", "2026-01-01", "", "0.44%", "0.09"]])), [[0.44, 0.09]]);
assert.deepEqual(rates(plan([["A", "2026-01-01", "", "44%", "0.5"]])), [[44, 0.5]], "열람률이 소수가 아니면 클릭률은 그대로");

// 스티비 머리글, 열람 수와 클릭 수
{
  const head = ["캠페인명", "발송일", "발송 대상", "발송 성공", "오픈 수", "클릭 수"];
  const p = plan([["A", "2026-11-20 14:30", "1,300", "1,200", "600", "60"], ["B", "2026-11-19", "10", "0", "5", "1"], ["C", "2026-11-18", "", "", "5", "1"]], head);
  assert.deepEqual(p.rows.map((r) => [r.recipients, r.open_rate, r.click_rate]), [[1200, 50, 5], [0, null, null], [null, null, null]]);
  assert.deepEqual([p.rows[0].time, p.rows[0].sent_at], ["14:30", "2026-11-20T05:30:00.000Z"]);
  const q = plan([["A", "2026-11-20", "31.5%", "3.2%"]], ["제목", "발송일", "오픈율(%)", "클릭률 (%)"]);
  assert.deepEqual(rates(q), [[31.5, 3.2]]);
}

// 건너뛰는 줄과 이유
{
  const p = plan([["", "2026-01-01"], ["A", ""], ["B", "어제"], ["C", "2026-12-29"], ["D", "2026-01-01", "", "101%"], ["E", "2026-01-01", "", "", "-1"], ["F", "2026-01-01", "많음"], ["G", "2026-01-01", "", "높음"], ["H", "2026-12-28"]]);
  assert.deepEqual(reasons(p), ["제목이 비어 있음", "보낸 날이 비어 있음", "보낸 날을 읽을 수 없음", "보낸 날이 오늘보다 뒤임", "열람률이 0~100을 벗어남", "클릭률이 0~100을 벗어남", "받은 사람 수을 읽을 수 없음".replace("수을", "수를"), "열람률을 읽을 수 없음"]);
  assert.deepEqual(p.skips.map((s) => s.row), [2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(p.rows[0].sent_at, now.toISOString(), "오늘인데 정오 전이면 지금");
}

// 제목 200자
assert.equal(Array.from(plan([["가".repeat(199) + "😀끝", "2026-01-01"]]).rows[0].subject).length, 200);

// 300줄: 일곱 개 미리 보기(늦은 날부터), 단순 평균
{
  const day = (i: number) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
  const p = plan(Array.from({ length: 300 }, (_, i) => [`메일 ${i}`, day(i), "100", i % 2 ? "40%" : "", ""]));
  assert.deepEqual([p.count, p.rows.length, p.preview.length, p.avg_open_rate], [300, 300, 7, 40]);
  assert.deepEqual(p.preview.map((r) => r.date), [299, 298, 297, 296, 295, 294, 293].map(day));
}

// 같은 줄이 있는 파일: 처음에는 모두 넣고, 다시 올리면 있는 개수만큼만 이미 있는 것이다
{
  const rows = [["A", "2026-11-20"], ["A", "2026-11-20"], ["A", "2026-11-21"]];
  const first = plan(rows, ["제목", "보낸 날"]);
  assert.deepEqual([first.count, first.existing], [3, 0]);
  const saved = first.rows.map((r) => ({ subject: r.subject, sent_at: r.sent_at }));
  const again = plan(rows, ["제목", "보낸 날"], saved);
  assert.deepEqual([again.count, again.existing, again.rows.length, again.period, again.preview.length], [0, 3, 3, null, 0]);
  const more = plan([...rows, rows[0]], ["제목", "보낸 날"], saved);
  assert.deepEqual([more.count, more.existing], [1, 3]);
}

// 파일 오류
const err = (csv: string) => (planSendImport(csv, { L: "ko", now }) as { error: string; message: string });
assert.equal(err("").error, "empty");
assert.equal(err("제목,받은 사람\r\nA,1\r\n").message, "필요한 열이 없어요: 보낸 날");
const big = (n: number) => "제목,보낸 날\r\n" + "A,2026-01-01\r\n".repeat(n);
assert.equal((planSendImport(big(5000), { L: "ko", now }) as SendPlan).count, 5000);
assert.equal(err(big(5001)).error, "tooManyRows");

// 목록의 가져온 줄: 올해(한국 시간)가 아니면 연도를 붙인다
const at = new Date("2026-12-28T00:00:00Z");
assert.equal(pastDay("2026-11-20T03:00:00Z", "ko", at), "11월 20일");
assert.equal(pastDay("2025-12-31T14:59:00Z", "ko", at), "2025년 12월 31일");
assert.equal(pastDay("2025-12-31T15:00:00Z", "ko", at), "1월 1일");

console.log("PASS test-import-send");
