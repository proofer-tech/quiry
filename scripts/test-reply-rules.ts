import assert from "node:assert/strict";
import { firstReplyGap, needsReply, previewMessage } from "../src/lib/reply-rules";

const m = (sender_type: string, min: number) => ({ sender_type, created_at: new Date(Date.UTC(2026, 11, 4, 0, min)).toISOString() });
const q = m("contact", 0), bot = m("bot", 0.01 * 0 + 1), op = m("operator", 10);

assert.equal(needsReply([q, bot]), true, "고객 질문 + bot 뿐이면 답장 필요");
assert.equal(needsReply([q, bot, op]), false, "상담원이 답하면 답장 필요 아님");
assert.equal(needsReply([q, op, m("contact", 20), m("bot", 21)]), true, "고객 재질문 뒤 bot 은 답장이 아님");
assert.equal(firstReplyGap([q, bot]), null, "bot 만 답한 대화는 첫 응답 없음");
assert.equal(firstReplyGap([q, bot, op]), 10 * 60000, "첫 응답은 bot 을 건너뛰고 operator 까지");
assert.equal(previewMessage([q, op, m("contact", 20), m("bot", 21)])?.sender_type, "contact", "미리보기는 bot 제외");
assert.equal(previewMessage([q, bot])?.sender_type, "contact");
console.log("ok");
