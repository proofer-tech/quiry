// 수신 동의 탭: CSV 형식과 직접 입력의 경로, 증빙 검증(서버 액션은 DB 없이 검증 분기만)
import assert from "node:assert/strict";
import { consentCsv, MANUAL_PATHS, type ConsentView } from "../src/lib/contact-consent";

const v = { events: [
  { id: 2, item_id: "i", item: "문자 광고", kind: "granted", source: "manual", meta: { path: "phone", evidence: "=HYPERLINK(\"x\")" }, occurred_at: "2026-12-01T00:00:00Z", text_id: null, version: null, note: null },
  { id: 1, item_id: "i", item: "문자 광고", kind: "withdrawn", source: "unsub_link", meta: {}, occurred_at: "2026-11-01T00:00:00Z", text_id: "t", version: "20261101-1", note: "처음 배포, 쉼표" },
] } as unknown as ConsentView;
const csv = consentCsv(v, ["a", "b", "c", "d", "e", "f", "g", "h"]);
assert.ok(csv.startsWith("﻿"), "BOM");
const lines = csv.trim().split("\r\n");
assert.equal(lines.length, 3);
assert.ok(!/(^|,)=HYPERLINK/.test(lines[1]), "수식은 그대로 실행되지 않게 막는다");
assert.ok(lines[2].includes('"처음 배포, 쉼표"'), "쉼표는 따옴표로 감싼다");
assert.deepEqual([...MANUAL_PATHS], ["phone", "paper", "event"]);
console.log("ok test-contact-consent");
