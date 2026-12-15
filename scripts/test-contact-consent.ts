// 수신 동의 탭: CSV 형식과 직접 입력의 경로, 증빙 검증(서버 액션은 DB 없이 검증 분기만)
import assert from "node:assert/strict";
import { consentCsv, consentTimeline, MANUAL_PATHS, type ConsentView } from "../src/lib/contact-consent";

const v = { events: [
  { id: 2, item_id: "i", item: "문자 광고", kind: "granted", source: "manual", meta: { path: "phone", evidence: "=HYPERLINK(\"x\")" }, occurred_at: "2026-12-01T00:00:00Z", text_id: null, version: null, note: null },
  { id: 1, item_id: "i", item: "문자 광고", kind: "withdrawn", source: "unsub_link", meta: {}, occurred_at: "2026-11-01T00:00:00Z", text_id: "t", version: "20261101-1", note: "처음 배포, 쉼표" },
], notices: [
  { id: "n1", item_id: "i", item: "문자 광고", kind: "result", email: "a@x.co", status: "bounced", sent_at: null, created_at: "2026-12-02T00:00:00Z", event_id: 2, at: "2026-12-02T00:00:00Z" },
] } as unknown as ConsentView;
const csv = consentCsv(v, ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"]);
assert.ok(csv.startsWith("﻿"), "BOM");
const lines = csv.trim().split("\r\n");
assert.equal(lines.length, 4);
assert.ok(lines[1].startsWith("2026-12-02") && lines[1].endsWith("result,a@x.co,bounced,,,,,"), "안내 기록 행이 시각순으로 섞인다");
assert.deepEqual(consentTimeline(v).map((r) => r.t), ["notice", "event", "event"]);
assert.ok(lines.every((l, i) => i === 0 || l.split(",").length >= 11 || l.includes('"')), "열 수");
assert.ok(!/(^|,)=HYPERLINK/.test(lines[2]), "수식은 그대로 실행되지 않게 막는다");
assert.ok(lines[3].includes('"처음 배포, 쉼표"'), "쉼표는 따옴표로 감싼다");
assert.deepEqual([...MANUAL_PATHS], ["phone", "paper", "event"]);
console.log("ok test-contact-consent");
