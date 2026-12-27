// 수신 동의 탭: CSV 형식과 직접 입력의 경로, 증빙 검증(서버 액션은 DB 없이 검증 분기만)
import assert from "node:assert/strict";
import { consentCsv, consentEvidenceText, consentTimeline, MANUAL_PATHS, type ConsentView } from "../src/lib/contact-consent";
import { t } from "../src/lib/i18n";

const v = { events: [
  { id: 2, item_id: "i", item: "문자 광고", kind: "granted", source: "manual", meta: { path: "phone", evidence: "=HYPERLINK(\"x\")" }, occurred_at: "2026-12-01T00:00:00Z", text_id: null, version: null, note: null },
  { id: 1, item_id: "i", item: "문자 광고", kind: "withdrawn", source: "unsub_link", meta: {}, occurred_at: "2026-11-01T00:00:00Z", text_id: "t", version: "20261101-1", note: "처음 배포, 쉼표" },
], notices: [
  { id: "n1", item_id: "i", item: "문자 광고", kind: "result", email: "a@x.co", status: "bounced", sent_at: null, created_at: "2026-12-02T00:00:00Z", event_id: 2, at: "2026-12-02T00:00:00Z" },
] } as unknown as ConsentView;
const csv = consentCsv(v, ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"], "되돌림", "거부 그대로");
assert.ok(csv.startsWith("﻿"), "BOM");
const lines = csv.trim().split("\r\n");
assert.equal(lines.length, 4);
assert.ok(lines[1].startsWith("2026-12-02") && lines[1].endsWith("result,a@x.co,bounced,,,,,,,,"), "안내 기록 행이 시각순으로 섞인다");
assert.deepEqual(consentTimeline(v).map((r) => r.t), ["notice", "event", "event"]);
assert.ok(lines.every((l, i) => i === 0 || l.split(",").length >= 11 || l.includes('"')), "열 수");
assert.ok(!/(^|,)=HYPERLINK/.test(lines[2]), "수식은 그대로 실행되지 않게 막는다");
assert.ok(lines[3].includes('"처음 배포, 쉼표"'), "쉼표는 따옴표로 감싼다");
assert.ok(!csv.includes("되돌림"), "되돌리지 않은 이력에는 표시가 없다");
const undoneCsv = consentCsv({ ...v, events: [{ ...v.events[0], undone_at: "2026-12-03T00:00:00Z" }], notices: [] }, ["a"], "되돌림", "거부 그대로");
assert.ok(undoneCsv.trim().split("\r\n")[1].endsWith(",customer,,되돌림,"), "되돌린 이력은 되돌림으로 보인다");
const one = (e: object) => consentCsv({ ...v, events: [{ ...v.events[0], ...e }], notices: [] }, ["a"], "되돌림", "거부 그대로").trim().split("\r\n")[1];
assert.ok(one({ history_only: true, meta: { date_column: "가입일" } }).endsWith(",customer,,거부 그대로,가입일"), "이력만 남은 동의와 날짜 열");
assert.ok(one({ history_only: true, undone_at: "u" }).endsWith(",customer,,되돌림,"), "되돌린 이력은 되돌림이 앞선다");
assert.deepEqual([...MANUAL_PATHS], ["phone", "paper", "event"]);
// 이력 줄 증빙: 사전에 없는 경로로 예외가 나지 않고, 가져오기 기록은 '직접 입력'으로 보이지 않는다
for (const L of ["ko", "en"] as const) {
  const C = (k: string, x?: Record<string, string>) => t(L, `console.consent.${k}`, x);
  const sb = consentEvidenceText("import", { path: "스티비 가져오기", evidence: "스티비에서 옮김, 수신동의일 없음 (구독일)" }, C)!;
  assert.equal(sb, L === "ko" ? "스티비에서 옮김, 수신동의일 없음 (구독일)" : "Moved from Stibee, no consent date (구독일)");
  assert.ok(!sb.includes(C("src.manual")), "가져오기는 직접 입력이 아니다");
  assert.equal(consentEvidenceText("import", { evidence: "스티비에서 옮김, 수신동의일 없음 (가져온 시각)" }, C), C("stibeeNoDate", { via: C("importedAt") }));
  assert.equal(consentEvidenceText("manual", { path: "스티비 가져오기", evidence: "x" }, C), C("manualBy", { path: "스티비 가져오기", evidence: "x" }));
  assert.equal(consentEvidenceText("manual", { path: "phone", evidence: "x" }, C), C("manualBy", { path: C("m.path.phone"), evidence: "x" }));
  assert.equal(consentEvidenceText("import", {}, C), null);
}
console.log("ok test-contact-consent");
