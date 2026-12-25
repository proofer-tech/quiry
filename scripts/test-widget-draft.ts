// open({ message }) 로 받은 글 거르기와 로더 전달 시험. 실행: npx -y tsx scripts/test-widget-draft.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanDraft, DRAFT_MAX } from "../src/lib/widget-draft";

assert.equal(cleanDraft("안녕하세요"), "안녕하세요");
assert.equal(cleanDraft("<b>x</b>"), "<b>x</b>", "해석하지 않고 글자 그대로");
assert.equal(cleanDraft("a".repeat(DRAFT_MAX + 50))!.length, DRAFT_MAX, "상한 500자");
for (const bad of [undefined, null, 5, {}, [], true, "", "   \n"]) assert.equal(cleanDraft(bad), null);
assert.equal(cleanDraft("a\r\nb"), "a\nb");

// 로더: message 가 문자열일 때만 넘기고 나머지는 null. open() 과 open({ spot }) 은 message 가 null
const src = readFileSync(new URL("../loader/chat.js", import.meta.url), "utf8");
assert.match(src, /message: typeof o\.message == "string" \? o\.message : null/);
console.log("PASS widget draft");
