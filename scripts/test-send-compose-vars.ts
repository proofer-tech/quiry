import assert from "node:assert/strict";
import { blockTexts, gaps, tokenOf, toVars, varOpts, type Person } from "../src/lib/send-compose-vars";
import { fillVars } from "../src/lib/send-vars";
import { renderMail } from "../src/lib/send-blocks";
import { COMPOSE_LABELS, labels } from "../src/app/send/labels";
// 치환자 입력(메뉴) 쪽 순수 함수 시험: 값 있는 사람 수, 기본값 경고와 제외, 토큰 만들기
const T = { vName: "이름", vEmail: "이메일", vPhone: "전화", tkName: "이름", tkEmail: "이메일", tkField: "필드" };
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
assert.deepEqual(blockTexts([{ type: "p", runs: [{ text: "안녕 " }, { text: "", v: true }] }, { type: "btn", label: "신청", url: "https://a.co" }] as never), ["안녕 {name}", "신청", "https://a.co"]);
// 영어 화면: 메뉴가 영어 키를 넣고, 그 토큰이 문자(fillVars)와 메일(renderMail)에서 값으로 바뀐다. 사전의 두 언어 키를 그대로 쓴다
for (const [L, want] of [["ko", "{이름}/{이메일}/{필드.회사}"], ["en", "{name}/{email}/{field.회사}"]] as const) {
  const toks = varOpts(people, ["회사"], labels(L, "send.compose", COMPOSE_LABELS)).map((x) => tokenOf(x, "")).join("/");
  assert.equal(toks, want);
  assert.equal(fillVars(toks, toVars(people[0]), "-").text, "서연/a@x.co/루프랩");
  const mail = renderMail({ subject: "s", preheader: "", blocks: [{ type: "p", runs: [{ text: toks }] }], name: people[0].name, vars: toVars(people[0]), nameFallback: "-", sender: {} as never, brandName: "b", unsubUrl: "#", replyNote: "", unsubLabel: "", sentByLabel: null });
  assert.ok(mail.text.includes("서연/a@x.co/루프랩"));
}
console.log("ok");
