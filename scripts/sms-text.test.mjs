// 실행: npx -y tsx --conditions=react-server scripts/sms-text.test.mjs
import "../src/lib/notify/core.ts"; // 운영과 같은 진입 순서(순환 import 때문에 core 가 먼저)
import assert from "node:assert/strict";
import { smsBytes, smsReplyText, smsCodeText } from "../src/lib/notify/adapters/sms.ts";

assert.equal(smsReplyText("퀴리", "quiry.me/c/7kq2xy", "quiry.me/n/7kq2xy"), "[퀴리] 문의에 답변이 왔어요.\nquiry.me/c/7kq2xy\n알림 끄기 quiry.me/n/7kq2xy");
assert.equal(smsCodeText("퀴리", "123456").split("\n")[0], "[퀴리] 확인 코드 123456");
assert.ok(smsBytes(smsCodeText("퀴리", "123456")) <= 90);
// 긴 이름: 줄이지 않으면 90바이트 초과, 줄이면 앞 10자만 남는다
const long = "가나다라마바사아자차".repeat(3);
assert.ok(smsBytes(`[${long}] 문의에 답변이 왔어요.\nquiry.me/c/7kq2xy\n알림 끄기 quiry.me/n/7kq2xy`) > 90);
const t = smsReplyText(long, "quiry.me/c/7kq2xy", "quiry.me/n/7kq2xy");
assert.ok(t.startsWith("[가나다라마바사아자차] 문의에"));
assert.ok(smsBytes(t) <= 90);
// 영어: 긴 워크스페이스 이름도 90바이트 안
const en = smsReplyText(long, "quiry.me/c/7kq2xy", "quiry.me/n/7kq2xy", "en");
assert.equal(smsReplyText("Acme", "quiry.me/c/7kq2xy", "quiry.me/n/7kq2xy", "en"), "[Acme] You have a reply.\nquiry.me/c/7kq2xy\nTurn off: quiry.me/n/7kq2xy");
assert.ok(smsBytes(en) <= 90, String(smsBytes(en)));
assert.ok(smsBytes(smsCodeText(long, "123456", "en")) <= 90, String(smsBytes(smsCodeText(long, "123456", "en"))));
console.log("ok");
