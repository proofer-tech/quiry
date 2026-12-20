// 발송 크레딧 호출 시험(rpc 를 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-credit.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
(async () => {
  const { creditHold, creditRelease, settleError } = require("../src/lib/send-data");
  const calls: [string, Record<string, unknown>][] = [];
  let short = 0;
  const fake = async (fn: string, a: Record<string, unknown>) => { calls.push([fn, a]); return fn === "consume_credit" ? short : null; };
  ok((await creditHold("w1", "r1", fake as never)) === 0, "잔액이 있으면 부족 0");
  const c = calls[0];
  ok(c[0] === "consume_credit" && c[1].p_meter === "send_mail" && c[1].p_qty === 1 && c[1].p_ref_type === "send_recipient" && c[1].p_ref_id === "r1", "받는 사람 한 명마다 send_mail 1건, ref 는 받는 사람 id");
  short = 30;
  ok((await creditHold("w1", "r2", fake as never)) === 30, "모자라면 부족분을 돌려주고 막지 않는다");
  const boom = async () => { throw new Error("db down"); };
  ok((await creditHold("w1", "r3", boom as never)) === 0, "장부 오류는 발송을 막지 않는다");
  calls.length = 0;
  await creditRelease("w1", "r1", fake as never);
  ok(calls[0][0] === "credit_refund" && calls[0][1].p_ref_id === "r1", "반환은 같은 ref");
  calls.length = 0;
  await settleError({ id: "r1", attempts: 0, ws: "w1" }, new Error("MessageRejected"), fake as never);
  ok(calls.some((x) => x[0] === "credit_refund"), "발송 실패는 반환");
  calls.length = 0;
  const thr = Object.assign(new Error("rate"), { name: "TooManyRequestsException" });
  await settleError({ id: "r1", attempts: 0, ws: "w1" }, thr, fake as never);
  ok(!calls.some((x) => x[0] === "credit_refund"), "재시도 대기는 반환하지 않는다(재호출은 멱등)");
})();
