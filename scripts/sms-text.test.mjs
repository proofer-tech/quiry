// 실행: node --conditions react-server --experimental-strip-types scripts/sms-text.test.mjs
import assert from "node:assert/strict";
import { smsBytes, smsReplyText, smsCodeText } from "../src/lib/notify/adapters/sms.ts";

assert.equal(smsReplyText("퀴리", "q.kr/c/ab12"), "[퀴리] 문의에 답변이 왔어요.\nq.kr/c/ab12");
assert.equal(smsCodeText("퀴리", "123456").split("\n")[0], "[퀴리] 확인 코드 123456");
assert.ok(smsBytes(smsCodeText("퀴리", "123456")) <= 90);
// 긴 이름: 줄이지 않으면 90바이트 초과, 줄이면 앞 10자만 남는다
const long = "가나다라마바사아자차".repeat(3);
assert.ok(smsBytes(`[${long}] 문의에 답변이 왔어요.\nq.kr/c/ab12`) > 90);
const t = smsReplyText(long, "q.kr/c/ab12");
assert.ok(t.startsWith("[가나다라마바사아자차] 문의에"));
assert.ok(smsBytes(t) <= 90);
console.log("ok");
