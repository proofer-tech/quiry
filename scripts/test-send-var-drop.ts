// 값도 기본값도 없는 받는 사람을 보내기 확정에서 빼고(D16) 그 수를 excluded.vars 에 남기는지, 작성 화면에 받는 사람별 미리보기와 배너가 붙었는지 본다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-var-drop.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dropUnfilled, usesFields } from "../src/lib/send-vars";
import { blockTexts } from "../src/lib/send-compose-vars";

const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
const vars = [
  { name: "서연", email: "a@x.co", fields: { 회사: "루프랩", 날짜: "12월 9일" } },
  { name: null, email: "b@x.co", fields: { 날짜: "12월 9일" } },
  { name: "민", email: "c@x.co", fields: { 회사: "루프" } },
];
// 회사는 기본값이 있어 b 를 빼지 않고, 날짜는 기본값이 없어 c 를 뺀다. 이름은 비어도 대체 문구로 채운다
const texts = ["{이름} 님", "{필드.회사|귀사} 에서 {필드.날짜} 에"];
const r = dropUnfilled(items, vars, texts, "고객");
assert.deepEqual(r.keep.map((x) => x.id), ["a", "b"]); assert.equal(r.excluded, 1);
assert.equal(dropUnfilled(items, vars, ["{이름} 님", "{이메일}"], "고객").excluded, 0);
assert.equal(usesFields(texts), true); assert.equal(usesFields(["{이름} {이메일}"]), false);
// 본문 조각에 들어간 치환자도 제외 판정에 쓰인다
const bt = blockTexts([{ type: "p", runs: [{ text: "행사 {필드.날짜}" }] }] as never);
assert.equal(dropUnfilled(items, vars, bt, "고객").excluded, 1);
console.log("PASS 값 없는 받는 사람 제외", JSON.stringify(r));

// 발송 경로 연결: planSend 가 빼고, confirmSend 가 excluded 에 남기고, 실제 발송이 같은 치환자 값을 쓴다
const sd = readFileSync("src/lib/send-data.ts", "utf8");
assert.match(sd, /dropUnfilled\(kept, await varsFor\(/);
assert.match(sd, /ex = \{ \.\.\.f\.excluded, vars: dv\.excluded \}/);
assert.match(sd, /const excluded = \{ off: r\.off, bounced: r\.bounced, \.\.\.r\.ex \}/);
assert.match(sd, /vars: vs\[k\] \}, map, L\)/);
const cp = readFileSync("src/app/send/Composer.tsx", "utf8");
assert.match(cp, /<Stepper people=\{rv\.people\}/); assert.match(cp, /<Banners warn=\{g\.warn\} drop=\{g\.drop\}/);
assert.match(cp, /row\("v", ok\.vars, T\.sumVars\)/);
console.log("PASS 발송 경로와 작성 화면 연결");
