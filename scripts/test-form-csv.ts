// 응답 CSV 머리글과 상태 값이 계정 언어를 따르는지. 실행: npx -y tsx scripts/test-form-csv.ts
import assert from "node:assert/strict";
import { csvOf } from "../src/lib/forms-filter";

const rows = [{ answers: { a: "x" }, submitted_at: "2026-01-01T00:00:00Z", contact_id: null, contact_verified: false, import_id: null, state: "closed", reply: "need" }];
const of = (L: "ko" | "en") => csvOf([{ key: "a" }], rows, new Map(), L);
assert.equal(of("ko"), "\uFEFFa,제출 시각,대화 상태,답장,quiry 고객\r\nx,2026-01-01 09:00:00,종료,답장 필요,\r\n");
assert.equal(of("en"), "\uFEFFa,Submitted at,Conversation status,Reply,quiry contact\r\nx,2026-01-01 09:00:00,Closed,Needs reply,\r\n");
console.log("ok");
