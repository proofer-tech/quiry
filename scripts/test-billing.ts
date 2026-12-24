// 결제 정기 작업 시험. 플래그가 꺼져 있으면 DB 도 PayApp 도 부르지 않는다. 실행: npx -y tsx scripts/test-billing.ts
import { runBilling } from "../src/lib/billing";
import { chargeWithCard, requestManualCharge } from "../src/lib/payapp-charge";
import { encryptBill } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
(async () => {
  const calls: string[] = [];
  const rpc = async (fn: string) => { calls.push("rpc:" + fn); return (fn === "credit_auto_charge_due" ? [{ workspace_id: "w", pack_code: "pack2", won: 22000, credits: 500000 }] : 1) as never; };
  const charge = async () => { calls.push("charge"); return { ok: true as const, mulNo: "m1" }; };
  const keys = { PAYAPP_USERID: "u", PAYAPP_LINKKEY: "k", PAYAPP_LINKVAL: "v", PAYAPP_REQUESTKEY: "r", PAYAPP_BILLKEY_SECRET: "b" };
  for (const env of [{}, keys, { ...keys, PAYAPP_ENABLED: "0" }, { PAYAPP_ENABLED: "1" }]) {
    const r = await runBilling({ rpc, charge, env });
    ok(r.skipped && calls.length === 0, "꺼져 있으면 외부 호출 0: " + JSON.stringify(Object.keys(env)));
  }
  const r = await runBilling({ rpc, charge, env: { ...keys, PAYAPP_ENABLED: "1" } });
  ok(!r.skipped && r.charged === 1, "켜면 강등, 판정, 카드 결제 순서로 돈다");
  ok(calls.join(",") === "rpc:credit_billing_expire,rpc:business_cancel_expire,rpc:credit_auto_charge_due,charge", "호출 순서 " + calls.join(","));
  // 카드 결제 경로: 가짜 rpc 와 가짜 billPay 로 확인한다
  const on = { ...keys, PAYAPP_ENABLED: "1" };
  const enc = encryptBill("BILLKEY", on);
  type Log = { fn: string; a: Record<string, unknown> }[];
  const mk = (begin: unknown) => { const log: Log = []; return { log, rpc: (async (fn: string, a: Record<string, unknown>) => { log.push({ fn, a }); return fn === "payment_charge_begin" ? begin : null; }) as never }; };
  const okBegin = { ok: true, payment_id: "p1", enc_bill: enc, phone: "01012345678", amount: 24200, credits: 500000 };
  let paid: Record<string, unknown>[] = [];
  const payOk = (async (x: Record<string, unknown>) => { paid.push(x); return { ok: true as const, mul_no: "M9", receiptUrl: "", price: "24200" }; }) as never;
  let m = mk(okBegin);
  let r1 = await chargeWithCard({ ws: "w", pack: "pack2", auto: true }, { rpc: m.rpc, pay: payOk, env: on, baseUrl: "https://x" });
  ok(r1.ok && paid.length === 1 && paid[0].price === 24200 && paid[0].encBill === "BILLKEY" && paid[0].phone === "01012345678", "청구액(VAT 포함 24200)과 복호화한 빌링키로 billPay 한다");
  ok(m.log.map((l) => l.fn).join() === "payment_charge_begin,payment_charge_finish" && m.log[1].a.p_result === "sent" && m.log[1].a.p_mul_no === "M9", "결제 행을 먼저 만들고 결과를 기록한다");
  // 카드 없음, 이중 청구 방지: begin 이 거절하면 PayApp 을 부르지 않는다
  for (const error of ["no_card", "in_progress"]) {
    paid = []; m = mk({ ok: false, error });
    const r = await chargeWithCard({ ws: "w", pack: "pack2", auto: true }, { rpc: m.rpc, pay: payOk, env: on });
    ok(!r.ok && r.error === error && paid.length === 0 && m.log.length === 1, error + " 이면 결제하지 않는다");
  }
  // 결과를 모르는 건(네트워크)은 unknown, 거절은 failed
  m = mk(okBegin);
  await chargeWithCard({ ws: "w", pack: "pack2", auto: true }, { rpc: m.rpc, pay: (async () => ({ ok: false, error: "payapp_network" })) as never, env: on });
  ok(m.log[1].a.p_result === "unknown", "응답을 못 받으면 unknown 으로 남긴다");
  m = mk(okBegin);
  await chargeWithCard({ ws: "w", pack: "pack2", auto: true }, { rpc: m.rpc, pay: (async () => ({ ok: false, error: "한도 초과" })) as never, env: on });
  ok(m.log[1].a.p_result === "failed" && m.log[1].a.p_error === "한도 초과", "거절은 failed 와 사유를 남긴다");
  // 수동 충전: 소유자만
  paid = []; m = mk(okBegin);
  const nr = await requestManualCharge({ isOwner: false, workspaceId: "w", accountId: "a" }, "pack2", { rpc: m.rpc, pay: payOk, env: on });
  ok(!nr.ok && nr.error === "forbidden" && m.log.length === 0 && paid.length === 0, "소유자가 아니면 DB 도 PayApp 도 부르지 않는다");
  const or = await requestManualCharge({ isOwner: true, workspaceId: "w", accountId: "a" }, "pack2", { rpc: m.rpc, pay: payOk, env: on });
  ok(or.ok && m.log[0].a.p_auto === false && m.log[0].a.p_actor === "a" && paid.length === 1, "소유자의 수동 충전은 같은 경로로 결제한다");
  // 플래그가 꺼지면 외부 호출 없음
  paid = []; m = mk(okBegin);
  const off = await chargeWithCard({ ws: "w", pack: "pack2", auto: false }, { rpc: m.rpc, pay: payOk, env: keys });
  ok(!off.ok && off.error === "flag_off" && m.log.length === 0 && paid.length === 0, "플래그가 꺼지면 외부 호출이 없다");
  // 플래그 꺼짐에서 billPay 도 fetch 를 하지 않는다
  const f = globalThis.fetch; let fetched = 0; globalThis.fetch = (async () => { fetched++; return new Response(""); }) as never;
  const { billPay } = await import("../src/lib/payapp");
  await billPay({ encBill: "e", goodname: "g", price: 24200, phone: "0" }, {});
  globalThis.fetch = f; ok(fetched === 0, "꺼져 있으면 fetch 도 없다");
})();
