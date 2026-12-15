// Throttling 되돌림과 백오프 시험(rpc 를 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-throttle.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
(async () => {
  const { settleError, isThrottle, backoffSec, THROTTLE_MAX } = require("../src/lib/send-data");
  const calls: [string, Record<string, unknown>][] = [];
  const fake = async (fn: string, a: Record<string, unknown>) => { calls.push([fn, a]); return fn === "cmd_send_requeue" ? "queued" : null; };
  const thr = Object.assign(new Error("Maximum sending rate exceeded."), { name: "TooManyRequestsException" });
  ok(isThrottle(thr) && !isThrottle(new Error("MessageRejected")), "Throttling 만 골라낸다");
  const r = await settleError({ id: "r1", attempts: 0 }, thr, fake as never);
  ok(r === "queued" && calls[0][0] === "cmd_send_requeue" && calls[0][1].p_delay_sec === 2, "Throttling 은 queued 로 되돌리고 2초 뒤로 민다");
  await settleError({ id: "r1", attempts: 3 }, thr, fake as never);
  ok(calls[1][1].p_delay_sec === 16 && calls[1][1].p_max === THROTTLE_MAX, "시도가 늘수록 지수로 늘고 상한을 함께 넘긴다");
  ok(backoffSec(10) === 60, "백오프는 60초를 넘지 않는다");
  const f = await settleError({ id: "r2", attempts: 0 }, new Error("MessageRejected"), fake as never);
  ok(f === "failed" && calls[2][0] === "cmd_send_mark" && calls[2][1].p_status === "failed", "그 밖의 오류는 바로 failed");
})();
