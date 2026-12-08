// quiry 센드 메일 본문 만들기, 블록 정리, 보내기 전 확인, 받는 사람 파일 읽기, Resend 웹훅 서명 확인 시험. 실행: npx tsx scripts/test-send-blocks.ts
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { cleanBlocks, fillName, linkUrls, mailChecks, preflight, renderMail } from "../src/lib/send-blocks";
import { parseEmails } from "../src/app/send/parse-emails";
import { verify, unquote } from "../src/app/api/send/webhook/verify";

const NAME = "{이름}";
// 1단계에서 저장한 옛 형식은 새 블록으로 바뀐다
const legacy = cleanBlocks([{ type: "text", text: `${NAME} hello https://example.com/a?x=1&y=2.` }, { type: "heading", text: "Head" }, { type: "button", label: "Apply", url: "https://example.com/apply" }, { type: "divider" }]);
assert.deepEqual(legacy.map((b) => b.type), ["p", "h2", "btn", "hr"]);
assert.deepEqual(linkUrls(legacy), ["https://example.com/a?x=1&y=2", "https://example.com/apply"]);

const blocks = cleanBlocks([
  { type: "p", runs: [{ text: "", v: true }, { text: " hello ", b: true }, { text: "site", href: "https://example.com/a?x=1&y=2" }, { text: "bad", href: "javascript:alert(1)" }] },
  { type: "h1", runs: [{ text: "Big" }] },
  { type: "h2", runs: [{ text: "Small" }] },
  { type: "quote", runs: [{ text: "Quoted", i: true }] },
  { type: "ul", items: [[{ text: "one" }], [{ text: "two" }], []] },
  { type: "ol", items: [[{ text: "first" }]] },
  { type: "img", url: "https://cdn.example.com/a.png", alt: "Poster" },
  { type: "btn", label: "Apply", url: "https://example.com/apply" },
  { type: "hr" }, { type: "sp", size: 48 },
  { type: "script", text: "x" }, // 버려진다
]);
assert.equal(blocks.length, 10, "모르는 종류는 버린다");
const para = blocks[0] as { runs: { text: string; href?: string }[] };
assert.equal(para.runs.find((r) => r.text === "bad")?.href, undefined, "http 가 아닌 링크는 버린다");
assert.deepEqual(linkUrls(blocks), ["https://example.com/a?x=1&y=2", "https://example.com/apply"]);
assert.equal(fillName(`${NAME} / {name}`, " Kim ", "there"), "Kim / Kim");
assert.equal(fillName(NAME, null, "there"), "there");

const base = {
  subject: "Hi", preheader: "pre", blocks, name: "Kim <b>", nameFallback: "there", sender: { company: "Proofer", address: "Seoul", contact: "a@b.co" }, brandName: "Proofer",
  unsubUrl: "https://send.quiry.me/u/TOKEN", replyNote: "Reply", unsubLabel: "Unsubscribe", sentByLabel: "Sent with quiry Send",
};
const r = renderMail({ ...base, linkMap: { "https://example.com/apply": "https://link.quiry.me/aB3x9K" } });
assert.ok(r.html.includes("https://send.quiry.me/u/TOKEN"), "수신 거부 링크");
assert.ok(r.html.includes("Proofer \u00B7 Seoul \u00B7 a@b.co"), "보내는 사람 정보");
assert.ok(r.html.includes("https://link.quiry.me/aB3x9K") && !r.html.includes('href="https://example.com/apply"'), "링크가 켜져 있으면 버튼 주소를 quiry 링크로 바꾼다");
assert.ok(r.html.includes("Kim &lt;b&gt;") && !r.html.includes("Kim <b>"), "이름은 이스케이프한다");
assert.ok(r.text.includes("Unsubscribe: https://send.quiry.me/u/TOKEN"));
const off = renderMail(base); // linkMap 없음: 링크를 바꾸지 않는다
assert.ok(off.html.includes('href="https://example.com/apply"') && !off.html.includes("link.quiry.me"), "링크가 꺼져 있으면 바꾸지 않는다");
assert.ok(!renderMail({ ...base, sentByLabel: null }).html.includes("Sent with quiry Send"), "Partner 는 quiry 표시를 뺀다");
assert.ok(!/뉴스레터|구독/.test(r.html), "메일에 뉴스레터, 구독이라는 말이 없다");

// 보낼 HTML: 표 레이아웃, 인라인 스타일, 너비 600px, 웹 안전 글꼴. 스크립트, 폼, 배경 이미지, flex, grid, 웹 글꼴이 없다
assert.ok(r.html.includes('width="600"') && r.html.includes("<table") && r.html.includes("<strong") && r.html.includes("<em") && r.html.includes("<blockquote") === false);
assert.ok(r.html.includes("<ul") && r.html.includes("<ol") && r.html.includes('alt="Poster"') && r.html.includes('height="48"'), "목록, 이미지 대체 텍스트, 여백");
assert.ok(/display:none[^>]*>pre/.test(r.html), "숨은 미리보기 문구");
assert.ok(!/<script|<form|display\s*:\s*(flex|grid)|background-image|@font-face|<link|<style/i.test(r.html), "금지된 코드가 없다");
assert.ok(r.text.includes("> Quoted") && r.text.includes("- one") && r.text.includes("1. first"));
const bad = mailChecks(renderMail({ ...base, blocks: cleanBlocks([{ type: "img", url: "https://x.co/a.png", alt: "" }, { type: "img", url: "" }, { type: "btn", label: "Go", url: "http://x.co" }]), subject: "" }).html,
  cleanBlocks([{ type: "img", url: "https://x.co/a.png", alt: "" }, { type: "img", url: "" }, { type: "btn", label: "Go", url: "http://x.co" }]), "");
assert.deepEqual(bad.filter((c) => !c.ok).map((c) => c.code).sort(), ["alt", "btnUrl", "imgEmpty", "subject"].sort(), "이미지 대체 텍스트, 버튼 https, 제목, 빈 이미지를 알린다");
const okc = mailChecks(r.html, blocks, "Hi");
assert.ok(okc.every((c) => c.ok) && okc.some((c) => c.code === "struct"));
const big = mailChecks("x".repeat(95 * 1024), [], "Hi");
assert.ok(big.find((c) => c.code === "size" && !c.ok && (c.kb ?? 0) > 90), "90KB 를 넘으면 경고한다");

assert.deepEqual(preflight("", [], {}), ["subject", "body", "sender"]);
assert.deepEqual(preflight("Hi", blocks, base.sender), []);
assert.deepEqual(preflight("Hi", cleanBlocks([{ type: "img", url: "https://x.co/a.png", alt: "" }, { type: "btn", label: "Go", url: "http://x.co" }]), base.sender).sort(), ["alt", "button"]);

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
