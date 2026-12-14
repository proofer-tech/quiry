import assert from "node:assert/strict";
import { fillName, renderMail } from "../src/lib/send-blocks";
import { fillVars, tally, previewFor, varsOfPicked } from "../src/lib/send-vars";

const NAME = "{이름}", FIELD = "{필드.plan}", COL = "{열.회사}";
// 회귀: {이름} 과 {name} 은 fillName 과 같다
for (const n of ["Kim", " Kim ", null, ""]) {
  assert.equal(fillVars(`${NAME}/{name}`, { name: n }, "there").text, fillName(`${NAME}/{name}`, n, "there"));
  assert.equal(fillVars(`${NAME}/{name}`, { name: n }, "there").missing.length, 0);
}
// 세 종류와 기본값
const v = { name: "Kim", email: "a@b.c", fields: { plan: "pro" }, cols: { "회사": "Acme" } };
assert.equal(fillVars(`{email} ${FIELD} ${COL}`, v, "x").text, "a@b.c pro Acme");
assert.equal(fillVars(`${FIELD}`, { fields: {} }, "x").text, "");
assert.deepEqual(fillVars(`${FIELD}`, { fields: {} }, "x").missing, ["field.plan"]);
assert.equal(fillVars(`{field.plan|free}`, { fields: { plan: " " } }, "x").text, "free");
assert.equal(fillVars(`{이름|고객}`, { name: "" }, "x").text, "고객");
assert.equal(fillVars("{unknown} {a|b}", v, "x").text, "{unknown} {a|b}");
// 집계
const people = [v, { name: "Lee", fields: { plan: "" }, cols: { "회사": "B" } }, { name: null, fields: { plan: "x" }, cols: {} }];
const t = tally(["hi " + NAME, `${FIELD} / ${COL}`], people, "there");
assert.deepEqual(t.hasValue, { name: 2, "field.plan": 2, "col.회사": 2 });
assert.deepEqual(t.excluded, [1, 2]);
assert.equal(t.sendable, 1);
assert.equal(tally([`${FIELD}|`.replace("}|", "|x}")], people, "t").excludedCount, 0);
// 미리보기(Picked 연결)
const pv = previewFor([`${NAME} ${COL}`], varsOfPicked({ email: "a@b.c", name: "Kim" }, { cols: {} }), "there");
assert.equal(pv.excluded, true);
assert.deepEqual(pv.missing, ["col.회사"]);
// renderMail: vars 치환, 옛 {이름} 만 쓰는 발송은 그대로
const base = { subject: "", preheader: "", name: "Kim", nameFallback: "there", sender: {}, brandName: "b", unsubUrl: "https://u", replyNote: "", unsubLabel: "", sentByLabel: null };
const blocks = [{ type: "p" as const, runs: [{ text: `${NAME} ${FIELD}` }] }];
assert.match(renderMail({ ...base, blocks, vars: { fields: { plan: "pro" } } }).text, /Kim pro/);
assert.match(renderMail({ ...base, name: null, blocks: [{ type: "p", runs: [{ text: NAME }] }] }).text, /there/);
console.log("send-vars ok");
