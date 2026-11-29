// FAQ 검증 시험(DB 불필요). 실행: npx -y tsx scripts/test-faq.ts
import assert from "node:assert/strict";
import { FAQ_MARK, parseFaq, splitFaqMessage } from "../src/lib/widget-faq";

const item = (n = 1) => ({ q: "q".repeat(n), a: "a" });
assert.deepEqual(parseFaq([]), []);
assert.deepEqual(parseFaq([{ q: " 안녕 ", a: "답" }, { q: "", a: "" }]), [{ q: "안녕", a: "답" }]);
assert.equal(parseFaq(Array(5).fill(item()))?.length, 5);
assert.equal(parseFaq(Array(6).fill(item())), null);
assert.ok(parseFaq([item(60)]));
assert.equal(parseFaq([item(61)]), null);
assert.ok(parseFaq([{ q: "q", a: "a".repeat(500) }]));
assert.equal(parseFaq([{ q: "q", a: "a".repeat(501) }]), null);
assert.equal(parseFaq([{ q: "q", a: "" }]), null);
assert.equal(parseFaq("x"), null);
assert.equal(parseFaq([{ q: 1, a: "a" }]), null);
assert.deepEqual(splitFaqMessage(`${FAQ_MARK}\n질문\n답 1줄\n답 2줄`), { q: "질문", a: "답 1줄\n답 2줄" });
assert.equal(splitFaqMessage("[FAQ] 일반 메시지"), null);
assert.equal(splitFaqMessage(`${FAQ_MARK}\n질문만`), null);
console.log("ok");
