import assert from "node:assert/strict";
import { smsBytes, planSms } from "../src/lib/send-sms-bytes";

assert.equal(smsBytes("abc"), 3);
assert.equal(smsBytes("가나a"), 5);
// 치환 전 템플릿은 90 이하(한글 40자=80 + {이름}은 치환 전 6바이트 = 86)
const tpl = "가".repeat(40) + "{이름}";
assert.ok(smsBytes(tpl) <= 90);
const people = [{ name: "Kim" }, { name: "김서연이에요" }, { name: "" }];
const p = planSms(tpl, people, "고객");
// Kim: 80+3=83 SMS, 긴 이름 6자: 80+12=92 LMS, 빈 이름은 대체 문구 고객 2자: 84 SMS
assert.deepEqual(p.perPerson.map((x) => [x.bytes, x.kind]), [[83, "sms"], [92, "lms"], [84, "sms"]]);
assert.equal(p.maxBytes, 92); assert.equal(p.sms, 2); assert.equal(p.lms, 1);
// 기본값 적용: 값이 비면 기본값 바이트로 센다
const d = planSms("가".repeat(40) + "{필드.x|가가가가가}", [{ fields: {} }, { fields: { x: "a" } }], "x");
assert.deepEqual(d.perPerson.map((x) => [x.bytes, x.kind]), [[90, "sms"], [81, "sms"]]);
// 값도 기본값도 없으면 제외
const e = planSms("{field.x}", [{ fields: {} }], "x");
assert.equal(e.excluded, 1); assert.equal(e.perPerson.length, 0); assert.equal(e.maxBytes, 0);
console.log("ok");
