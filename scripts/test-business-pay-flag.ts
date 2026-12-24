// 1단계 플래그 조합(PAYAPP, CREDIT 켜짐, BUSINESS 꺼짐): 등록 카드 결제는 모두 flag_off, 일회 결제와 통보 관련은 그대로. 실행: npx -y tsx scripts/test-business-pay-flag.ts
import { runBilling, startBusinessPayment, chargeBusiness } from "../src/lib/billing";
import { requestManualCharge } from "../src/lib/payapp-charge";
import { requestCardRegistration } from "../src/lib/payapp-card";
import { businessPayEnabled, payappEnabled } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
(async () => {
  const keys = { PAYAPP_USERID: "u", PAYAPP_LINKKEY: "k", PAYAPP_LINKVAL: "v", PAYAPP_REQUESTKEY: "r", PAYAPP_BILLKEY_SECRET: "b" };
  const stage1 = { ...keys, PAYAPP_ENABLED: "1", CREDIT_PAY_ENABLED: "1" };
  ok(payappEnabled(stage1) && !businessPayEnabled(stage1) && businessPayEnabled({ ...stage1, BUSINESS_PAY_ENABLED: "1" }) && !businessPayEnabled({ ...keys, BUSINESS_PAY_ENABLED: "1" }), "1단계 조합 판정");
  const calls: string[] = [];
  const rpc = (async (fn: string) => { calls.push(fn); return (fn.endsWith("_due") ? [] : 0) as never; }) as never;
  const charge = (async () => { calls.push("charge"); return { ok: true as const, mulNo: "m" }; }) as never;
  const r = await runBilling({ rpc, charge, env: stage1 });
  ok(!r.skipped && r.charged === 0 && !calls.includes("business_charge_due") && !calls.includes("credit_auto_charge_due") && !calls.includes("charge"), "runBilling: 강등은 돌지만 매달 결제와 자동 충전 판정, 결제는 부르지 않는다: " + calls.join());
  calls.length = 0;
  await runBilling({ rpc, charge, env: { ...stage1, BUSINESS_PAY_ENABLED: "1" } });
  ok(calls.includes("business_charge_due") && calls.includes("credit_auto_charge_due"), "BUSINESS 를 켜면 둘 다 돈다");
  calls.length = 0;
  let fetched = 0; const f = (async () => { fetched++; return new Response("state=1"); }) as typeof fetch;
  const m = await requestManualCharge({ isOwner: true, workspaceId: "w", accountId: "a" }, "pack2", true, { rpc, env: stage1 });
  const c = await requestCardRegistration({ isOwner: true, workspaceId: "w" }, { buyerName: "kim", buyerPhone: "01011112222" }, stage1, f);
  const b = await startBusinessPayment({ isOwner: true, workspaceId: "w" }, { rpc, env: stage1 });
  const bc = await chargeBusiness("w", "2026-12", { rpc, env: stage1 });
  ok(!m.ok && m.error === "flag_off" && !c.ok && c.error === "flag_off" && !b.ok && b.error === "flag_off" && bc === "skipped" && fetched === 0 && calls.length === 0, "수동 충전, 카드 등록 시작, Business+ 결제는 flag_off 이고 DB 와 PayApp 을 부르지 않는다");
  console.log("ok");
})();
