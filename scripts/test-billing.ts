// 결제 정기 작업 시험. 플래그가 꺼져 있으면 DB 도 PayApp 도 부르지 않는다. 실행: npx -y tsx scripts/test-billing.ts
import { runBilling } from "../src/lib/billing";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
(async () => {
  const calls: string[] = [];
  const rpc = async (fn: string) => { calls.push("rpc:" + fn); return (fn === "credit_auto_charge_due" ? [{ workspace_id: "w", pack_code: "pack2", won: 22000, credits: 500000 }] : 1) as never; };
  const pay = async () => { calls.push("pay"); return { ok: true as const, payurl: "u", mul_no: "m1" }; };
  const keys = { PAYAPP_USERID: "u", PAYAPP_LINKKEY: "k", PAYAPP_LINKVAL: "v", PAYAPP_REQUESTKEY: "r", PAYAPP_BILLKEY_SECRET: "b" };
  for (const env of [{}, keys, { ...keys, PAYAPP_ENABLED: "0" }, { PAYAPP_ENABLED: "1" }]) {
    const r = await runBilling({ rpc, pay, env });
    ok(r.skipped && calls.length === 0, "꺼져 있으면 외부 호출 0: " + JSON.stringify(Object.keys(env)));
  }
  const r = await runBilling({ rpc, pay, env: { ...keys, PAYAPP_ENABLED: "1" } });
  ok(!r.skipped && r.charged === 1, "켜면 강등, 판정, 결제 요청, 기록 순서로 돈다");
  ok(calls.join(",") === "rpc:credit_billing_expire,rpc:credit_auto_charge_due,pay,rpc:credit_auto_charge_record", "호출 순서 " + calls.join(","));
  // 플래그 꺼짐에서 requestPayment 도 fetch 를 하지 않는다
  const f = globalThis.fetch; let fetched = 0; globalThis.fetch = (async () => { fetched++; return new Response(""); }) as never;
  const { requestPayment } = await import("../src/lib/payapp");
  await requestPayment({ ws: "w", kind: "business", goodname: "g", price: 53900, phone: "0", feedbackUrl: "u" }, {});
  globalThis.fetch = f; ok(fetched === 0, "꺼져 있으면 fetch 도 없다");
})();
