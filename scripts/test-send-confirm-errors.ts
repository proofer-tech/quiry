// 보내기 확정이 "보내지 못했어요"로 뭉개지지 않는지 본다: SendError 코드마다 화면 문구가 있고, 예상 못한 예외는 단계가 붙는다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-confirm-errors.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sd = readFileSync("src/lib/send-data.ts", "utf8"), i18n = readFileSync("src/lib/i18n-send.ts", "utf8"), lb = readFileSync("src/app/send/labels.ts", "utf8");
const codes = /constructor\(public code: ([^,]+),/.exec(sd)![1].match(/"(\w+)"/g)!.map((c) => c.slice(1, -1));
// 확정 화면에서 사람이 풀 수 있는 코드(나머지는 check 로 묶이거나 확정 경로에서 나지 않는다)
for (const c of ["not_found", "not_draft", "disabled", "no_recipients", "past", "domain_required", "suspended", "ad_ack", "limit", "sender_required"]) {
  assert.ok(codes.includes(c), c);
  assert.ok(i18n.includes(`"send.compose.err.${c}"`), `문구 없음 ${c}`);
  assert.ok(lb.includes(`"err.${c}"`), `labels 없음 ${c}`);
}
for (const st of ["plan", "limit", "schedule", "enqueue"]) assert.ok(sd.includes(`stage("${st}"`), `단계 ${st}`);
assert.match(sd, /confirm\.\$\{name\}: /);
console.log("PASS 확정 오류 문구와 단계 로그");
