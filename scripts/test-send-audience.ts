// quiry 센드 받는 사람 조건 정리와 옛 형식 변환 시험. 실행: NODE_OPTIONS=--conditions=react-server npx tsx scripts/test-send-audience.ts
import assert from "node:assert/strict";
import { cleanCond, cleanIds, condQuery } from "../src/lib/send-audience";
import { cleanAudience } from "../src/lib/send-data";

const U = "0b1f3a52-7c1e-4d0a-9d6e-1a2b3c4d5e6f";
const c = cleanCond({ site: [U, "x"], tag: [U], contact: ["email", "fax"], mail: ["on", "off", "gone"], seen: "7d", src: ["widget", "x"], field: { [U]: "A", bad: "B" }, extra: 1 });
assert.deepEqual(c, { site: [U], tag: [U], contact: ["email"], mail: ["on", "off"], src: ["widget"], seen: "7d", field: { [U]: "A" } }, "알 수 없는 항목과 값은 버린다");
assert.deepEqual(cleanCond({ seen: "yesterday", tag: [] }), {}, "빈 항목과 모르는 기간은 조건이 아니다");
// 고객 목록과 같은 조회 키로 바뀐다
assert.deepEqual(condQuery(c), { sites: [U], tags: [U], contact: ["email"], sendMail: ["on", "off"], seen: "7d", src: ["widget"], fields: { [U]: "A" } });
assert.deepEqual(cleanIds([U, U, "nope", 3]), [U], "같은 고객은 한 번만, uuid 만");

// 1단계에서 저장한 audience(tag_ids, has_email)는 조건으로 바뀐다
assert.deepEqual(cleanAudience({ mode: "contacts", tag_ids: [U], has_email: true }), { mode: "contacts", cond: { tag: [U], contact: ["email"] }, out: [], add: [] });
assert.deepEqual(cleanAudience({ mode: "contacts", has_email: false }).cond, {});
assert.deepEqual(cleanAudience({ mode: "contacts", cond: { tag: [U] }, out: [U], add: ["bad"] }), { mode: "contacts", cond: { tag: [U] }, out: [U], add: [] }, "직접 뺌과 더함을 저장한다");
assert.deepEqual(cleanAudience({ mode: "manual", emails: [{ email: "A@x.co" }, { email: "a@x.co" }, { email: "bad" }] }).emails, [{ email: "a@x.co", name: "" }]);
console.log("send-audience ok");
