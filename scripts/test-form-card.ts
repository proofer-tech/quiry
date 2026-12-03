// 고객 화면 설문 카드 행 시험(DB 불필요). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-card.ts
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
const { cardRows } = await import("../src/lib/widget");
const qs = [
  { key: "name", label: "이름", hidden: false }, { key: "plan", label: "플랜", hidden: false },
  { key: "src", label: "유입", hidden: true }, { key: "memo", label: "", hidden: false }, { key: "multi", label: "관심", hidden: false },
];
const rows = cardRows(qs, { name: "김서연", src: "ad", memo: "안녕", multi: ["a", "b"] });
assert.deepEqual(rows, [{ label: "이름", value: "김서연" }, { label: "memo", value: "안녕" }, { label: "관심", value: "a, b" }]); // 숨긴 질문 제외, 빈 답 제외, 라벨이 없으면 키
assert.deepEqual(cardRows(qs, null), []);
console.log("ok");
