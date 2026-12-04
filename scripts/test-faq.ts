// FAQ 검증 시험(DB 불필요). 실행: npx -y tsx scripts/test-faq.ts
import assert from "node:assert/strict";
import { parseFaq, faqPair } from "../src/lib/widget-faq";
import { faqOf } from "../src/lib/attachments";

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
assert.deepEqual(faqOf({ attachments: [{ type: "faq", q: "질문", a: "답" }] }), { type: "faq", q: "질문", a: "답" });
assert.equal(faqOf({ attachments: [] }), null);
assert.equal(faqOf({}), null);
const fp = faqPair({ q: "질문", a: "답" });
assert.deepEqual(fp.contact, { body: "질문", attachments: [{ type: "faq", q: "질문" }] });
assert.deepEqual(fp.bot, { body: "답", attachments: [{ type: "faq", q: "질문", a: "답" }] });
assert.equal(faqOf(fp.contact)?.a, undefined);
console.log("ok");
