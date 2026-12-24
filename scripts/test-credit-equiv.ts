// 충전 묶음 환산(src/lib/credit-equiv.ts)이 크레딧 단가표와 같고, 시안의 숫자와 화면 문구가 맞는지 고정한다.
import assert from "node:assert/strict";
import { EQUIV, equivNum, equivRows } from "../src/lib/credit-equiv";
import { RATE_TABLE } from "../src/lib/credits-data";
import { PACKS } from "../src/lib/credit-pricing";
import { t } from "../src/lib/i18n";

assert.deepEqual(EQUIV.map((e) => e.meter), ["conversation", "send_mail", "form_response", "consent", "link_click"], "순서");
assert.deepEqual(EQUIV.map((e) => e.rate), [90, 10, 30, 1, 1]);
for (const e of EQUIV) assert.equal(RATE_TABLE.find((r) => r.meter === e.meter)?.rate, e.rate, `${e.meter} 단가`);

// 시안(SettingsPlan 의 .eq 세 줄)
const want: Record<string, string[]> = {
  pack1: ["1,100", "1만", "3,300", "10만", "10만"],
  pack2: ["5,500", "5만", "1만 6천", "50만", "50만"],
  pack3: ["2만 2천", "20만", "6만 6천", "200만", "200만"],
};
for (const p of PACKS) assert.deepEqual(equivRows(p.credits).map((r) => equivNum(r.n, "ko")), want[p.code], p.code);
assert.equal(equivRows(100000, ["link", "send"]).length, 2, "쓰는 팩만");
assert.equal(equivNum(11111, "en"), "11,000");

// 플랜 카드 문구(콘솔과 quiry.me 랜딩): 같은 순서와 숫자
const card = (c: number, L: "ko" | "en") => equivRows(c).map((r) => equivNum(r.n, L));
for (const [credits, keys] of [[100000, ["settings.plan.f1s", "flb.price.free.c1s"]], [1000000, ["settings.plan.b1s", "flb.price.biz.c1s"]]] as const) {
  for (const L of ["ko", "en"] as const) {
    const [conv, mail, form, consent] = card(credits, L);
    for (const k of keys) {
      const s = t(L, k);
      assert.ok([conv, mail, form, consent].every((x) => s.includes(x)), `${L} ${k}: ${s}`);
      const at = [conv, mail, form].map((x) => s.indexOf(x));
      assert.deepEqual([...at].sort((a, b) => a - b), at, `${L} ${k} 순서`);
      assert.ok(!s.includes("통합팩"));
    }
  }
}
console.log("credit-equiv ok");
