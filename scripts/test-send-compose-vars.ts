import assert from "node:assert/strict";
import { blockTexts, gaps, tokenOf, varOpts, type Person } from "../src/lib/send-compose-vars";
// 치환자 입력(메뉴) 쪽 순수 함수 시험: 값 있는 사람 수, 기본값 경고와 제외, 토큰 만들기
const T = { vName: "이름", vEmail: "이메일", vPhone: "전화" };
const people: Person[] = [
  { email: "a@x.co", name: "서연", fields: { 회사: "루프랩" } },
  { email: "b@x.co", name: null, fields: {} },
  { email: "c@x.co", name: "민", fields: { 회사: "" } },
];
const o = varOpts(people, ["회사", "나쁜{이름"], T);
assert.deepEqual(o.map((x) => x.key), ["이름", "이메일", "필드.회사"]);
assert.equal(o[0].have, 2); assert.equal(o[2].have, 1); assert.equal(o[2].sample, "루프랩");
assert.equal(tokenOf(o[2], " 귀사 "), "{필드.회사|귀사}"); assert.equal(tokenOf(o[2], "a|{b}"), "{필드.회사|ab}");
const g1 = gaps(["안녕 {필드.회사|귀사}"], people, T);
assert.equal(g1.warn[0].n, 2); assert.equal(g1.drop.length, 0); assert.equal(g1.excluded, 0);
const g2 = gaps(["{필드.회사}", "{이름}"], people, T);
assert.equal(g2.drop[0].n, 2); assert.equal(g2.excluded, 2);
assert.deepEqual(blockTexts([{ type: "p", runs: [{ text: "안녕 " }, { text: "", v: true }] }, { type: "btn", label: "신청", url: "https://a.co" }] as never), ["안녕 {이름}", "신청", "https://a.co"]);
console.log("ok");
