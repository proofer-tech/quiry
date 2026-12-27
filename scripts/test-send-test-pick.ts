// 시험 발송 창이 보이는 멤버를 본다. 실행: npx -y tsx scripts/test-send-test-pick.ts
import assert from "node:assert/strict";
import { findMembers, testRows } from "../src/lib/send-test-pick";

const all = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, name: i === 7 ? "김하늘".normalize("NFD") : `멤버${i}`, email: `u${i}@Example.com` }));
const ids = (picked: string[], members = all) => testRows(members, "m3", new Set(picked)).map((m) => m.id);

assert.deepEqual(ids(["m3"]), ["m3", "m0", "m1", "m2", "m4"]); // 내가 맨 위, 다섯 명
assert.deepEqual(ids([]), ["m3", "m0", "m1", "m2", "m4"]); // 나를 빼도 맨 위에 남는다
assert.deepEqual(ids(["m3", "m9"]), ["m3", "m9", "m0", "m1", "m2"]); // 검색해서 고른 사람은 위쪽에
assert.deepEqual(ids(["m3", "m11", "m10", "m9", "m8", "m7", "m6"]), ["m3", "m11", "m10", "m9", "m8", "m7", "m6"]); // 여섯 명 이상이면 고른 사람 모두
assert.deepEqual(ids(["m3"], all.slice(3, 4)), ["m3"]);
assert.equal(ids(["m3"], all.slice(0, 5)).length, 5);
assert.deepEqual(findMembers(all, " 김하늘 ").map((m) => m.id), ["m7"]); // NFC, 앞뒤 공백
assert.deepEqual(findMembers(all, "U11@example").map((m) => m.id), ["m11"]); // 이메일, 대소문자
assert.equal(findMembers(all, "없는 사람").length, 0);
console.log("PASS 시험 발송 받을 멤버 목록");
