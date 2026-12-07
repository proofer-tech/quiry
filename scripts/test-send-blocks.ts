// quiry 센드 메일 본문 만들기, 블록 정리, 보내기 전 확인, 받는 사람 파일 읽기, Resend 웹훅 서명 확인 시험. 실행: npx tsx scripts/test-send-blocks.ts
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { cleanBlocks, fillName, linkUrls, preflight, renderMail } from "../src/lib/send-blocks";
import { parseEmails } from "../src/app/send/parse-emails";
import { verify, unquote } from "../src/app/api/send/webhook/verify";

const NAME = "{이름}";
const blocks = cleanBlocks([
  { type: "text", text: `${NAME} hello https://example.com/a?x=1&y=2.` },
  { type: "button", label: "Apply", url: "https://example.com/apply" },
  { type: "image", url: "javascript:alert(1)" }, // 버려진다
  { type: "button", label: "Bad", url: "ftp://x" }, // 버려진다
  { type: "script", text: "x" }, // 버려진다
  { type: "divider" },
]);
assert.equal(blocks.length, 3, "http 가 아닌 주소와 모르는 종류는 버린다");
assert.deepEqual(linkUrls(blocks), ["https://example.com/a?x=1&y=2", "https://example.com/apply"]);
assert.equal(fillName(`${NAME} / {name}`, " Kim ", "there"), "Kim / Kim");
assert.equal(fillName(NAME, null, "there"), "there");

const base = {
  subject: "Hi", preheader: "pre", blocks, name: "Kim <b>", nameFallback: "there", sender: { company: "Proofer", address: "Seoul", contact: "a@b.co" }, brandName: "Proofer",
  unsubUrl: "https://send.quiry.me/u/TOKEN", replyNote: "Reply", unsubLabel: "Unsubscribe", sentByLabel: "Sent with quiry Send",
};
const r = renderMail({ ...base, linkMap: { "https://example.com/apply": "https://link.quiry.me/aB3x9K" } });
assert.ok(r.html.includes("https://send.quiry.me/u/TOKEN"), "수신 거부 링크");
assert.ok(r.html.includes("Proofer · Seoul · a@b.co"), "보내는 사람 정보");
assert.ok(r.html.includes("https://link.quiry.me/aB3x9K") && !r.html.includes('href="https://example.com/apply"'), "링크가 켜져 있으면 버튼 주소를 quiry 링크로 바꾼다");
assert.ok(r.html.includes("Kim &lt;b&gt;") && !r.html.includes("Kim <b>"), "이름은 이스케이프한다");
assert.ok(r.text.includes("Unsubscribe: https://send.quiry.me/u/TOKEN"));
const off = renderMail(base); // linkMap 없음: 링크를 바꾸지 않는다
assert.ok(off.html.includes('href="https://example.com/apply"') && !off.html.includes("link.quiry.me"), "링크가 꺼져 있으면 바꾸지 않는다");
assert.ok(!renderMail({ ...base, sentByLabel: null }).html.includes("Sent with quiry Send"), "Partner 는 quiry 표시를 뺀다");
assert.ok(!/뉴스레터|구독/.test(r.html), "메일에 뉴스레터, 구독이라는 말이 없다");

assert.deepEqual(preflight("", [], {}), ["subject", "body", "sender"]);
assert.deepEqual(preflight("Hi", blocks, base.sender), []);

assert.deepEqual(parseEmails("a@x.co, Kim\nb@x.co\nnoise\n\"Lee\",c@x.co;"), [{ email: "a@x.co", name: "Kim" }, { email: "b@x.co", name: undefined }, { email: "c@x.co", name: "Lee" }]);

// Resend(Svix) 서명
const key = Buffer.from("secret-key-bytes").toString("base64");
const body = '{"type":"email.opened"}', id = "msg_1", ts = String(Math.floor(Date.now() / 1000));
const sig = "v1," + createHmac("sha256", Buffer.from(key, "base64")).update(`${id}.${ts}.${body}`).digest("base64");
assert.ok(verify(`whsec_${key}`, id, ts, sig, body), "올바른 서명");
assert.ok(!verify(`whsec_${key}`, id, ts, sig, body + " "), "본문이 바뀌면 거부");
assert.ok(!verify("", id, ts, sig, body), "비밀값이 없으면 거부");
assert.ok(!verify(`whsec_${key}`, id, String(Number(ts) - 3600), sig, body), "오래된 요청은 거부");
assert.equal(unquote("thanks\n> old\n> older\nOn Mon, X wrote:\n> q"), "thanks");
console.log("send-blocks ok");
