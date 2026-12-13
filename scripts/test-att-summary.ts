// 첨부 요약 문구와 CSV 머리글 언어 시험. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-att-summary.ts
import assert from "node:assert/strict";
import { attachmentSummary, bodyIsSummary, type Attachment } from "../src/lib/attachments";
const img = (n: string): Attachment => ({ type: "image", path: n, name: n, size: 1, mime: "image/png" });
const file = (n: string): Attachment => ({ type: "file", path: n, name: n, size: 1, mime: "x/y" });
const a = [img("1"), img("2"), file("a.pdf"), file("b.pdf")];
assert.equal(attachmentSummary(a), "사진 2장, 파일: a.pdf 외 1개", "기본은 기존 한글 그대로");
assert.equal(attachmentSummary(a, "en"), "2 photos, File: a.pdf and 1 more");
assert.equal(attachmentSummary([img("1")], "en"), "1 photo");
for (const l of ["ko", "en"] as const) assert.ok(bodyIsSummary({ body: attachmentSummary(a, l), attachments: a }), `${l} 저장분도 요약으로 인식`);
assert.ok(!bodyIsSummary({ body: "안녕", attachments: a }));
const { csvOf } = await import("../src/lib/forms-filter");
const row = { answers: { q: "x" }, submitted_at: "2026-12-14T00:00:00Z", state: "open", reply: "need", contact_id: null, contact_verified: false } as never;
const en = csvOf([{ key: "q" } as never], [row], new Map(), "en");
assert.match(en, /q,Submitted at,Conversation status,Reply,quiry contact/); assert.match(en, /Open,Needs reply/);
assert.match(csvOf([{ key: "q" } as never], [row], new Map()), /제출 시각,대화 상태,답장,quiry 고객/);
console.log("att-summary: ok");
