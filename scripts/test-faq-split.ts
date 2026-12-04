// 옛 합쳐진 FAQ 메시지 분리 판별 시험. 실행: npx -y tsx scripts/test-faq-split.ts
import assert from "node:assert/strict";
import { splitLegacyFaq } from "../src/lib/attachments";
const old = { sender_type: "contact", body: "Q?", attachments: [{ type: "faq" as const, q: "Q?", a: "A." }] };
const [a, b] = splitLegacyFaq(old) as [typeof old, typeof old];
assert.equal(a.sender_type, "contact"); assert.equal(a.body, "Q?"); assert.equal((a.attachments[0] as { a?: string }).a, undefined);
assert.equal(b.sender_type, "bot"); assert.equal(b.body, "A."); assert.equal((b.attachments[0] as { a?: string }).a, "A.");
const fresh = { sender_type: "contact", body: "Q?", attachments: [{ type: "faq" as const, q: "Q?" }] };
assert.equal(splitLegacyFaq(fresh).length, 1);
assert.equal(splitLegacyFaq({ sender_type: "bot", body: "A.", attachments: old.attachments }).length, 1);
assert.equal(splitLegacyFaq({ sender_type: "contact", body: "hi" }).length, 1);
console.log("faq split ok");
