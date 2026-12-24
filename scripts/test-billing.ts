// 결제 정기 작업 시험. 플래그가 꺼져 있으면 DB 도 PayApp 도 부르지 않는다. 실행: npx -y tsx scripts/test-billing.ts
import { runBilling } from "../src/lib/billing";
import { CONSENT_VERSION } from "../src/lib/credit-pricing";
import { chargeWithCard, requestManualCharge } from "../src/lib/payapp-charge";
import { encryptBill, billPay as realBillPay } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
(async () => {
  const calls: string[] = [];
  const rpc = async (fn: string) => { calls.push("rpc:" + fn); return (fn === "business_charge_due" ? [] : fn === "credit_auto_charge_due" ? [{ workspace_id: "w", pack_code: "pack2", won: 22000, credits: 500000 }] : 1) as never; };
  const charge = async () => { calls.push("charge"); return { ok: true as const, mulNo: "m1" }; };
  const keys = { PAYAPP_USERID: "u", PAYAPP_LINKKEY: "k", PAYAPP_LINKVAL: "v", PAYAPP_REQUESTKEY: "r", PAYAPP_BILLKEY_SECRET: "b" };
  for (const env of [{}, keys, { ...keys, PAYAPP_ENABLED: "0" }, { PAYAPP_ENABLED: "1" }]) {
    const r = await runBilling({ rpc, charge, env });
    ok(r.skipped && calls.length === 0, "꺼져 있으면 외부 호출 0: " + JSON.stringify(Object.keys(env)));
  }
  const r = await runBilling({ rpc, charge, env: { ...keys, PAYAPP_ENABLED: "1", BUSINESS_PAY_ENABLED: "1" } });
  ok(!r.skipped && r.charged === 1, "켜면 강등, 판정, 카드 결제 순서로 돈다");
  ok(calls.join(",") === "rpc:credit_billing_expire,rpc:business_cancel_expire,rpc:business_charge_due,rpc:credit_auto_charge_due,charge,rpc:card_deletion_claim", "호출 순서 " + calls.join(","));
  // 카드 결제 경로: 가짜 rpc 와 가짜 billPay 로 확인한다
  const on = { ...keys, PAYAPP_ENABLED: "1", BUSINESS_PAY_ENABLED: "1" };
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
  await chargeWithCard({ ws: "w", pack: "pack2", auto: true }, { rpc: m.rpc, pay: (async () => ({ ok: false, error: "payapp_network", unknown: true })) as never, env: on });
  ok(m.log[1].a.p_result === "unknown", "응답을 못 받으면 unknown 으로 남긴다");
  m = mk(okBegin);
  await chargeWithCard({ ws: "w", pack: "pack2", auto: true }, { rpc: m.rpc, pay: (async () => ({ ok: false, error: "한도 초과" })) as never, env: on });
  ok(m.log[1].a.p_result === "failed" && m.log[1].a.p_error === "한도 초과", "거절은 failed 와 사유를 남긴다");
  // 응답 본문이 비었거나 깨졌으면 결제가 됐는지 모르므로 unknown, state=0 거절만 failed
  for (const [body, want] of [["", "unknown"], ["garbage", "unknown"], ["state=0&errorMessage=bad", "failed"]] as const) {
    m = mk(okBegin);
    await chargeWithCard({ ws: "w", pack: "pack2", auto: true }, { rpc: m.rpc, pay: ((a: never, e: never) => realBillPay(a, e, (async () => new Response(body)) as never)) as never, env: on });
    ok(m.log[1].a.p_result === want, `PayApp 응답 "${body}" -> ${want}`);
  }
  // 수동 충전: 소유자만
  paid = []; m = mk(okBegin);
  const nr = await requestManualCharge({ isOwner: false, workspaceId: "w", accountId: "a" }, "pack2", true, { rpc: m.rpc, pay: payOk, env: on });
  ok(!nr.ok && nr.error === "forbidden" && m.log.length === 0 && paid.length === 0, "소유자가 아니면 DB 도 PayApp 도 부르지 않는다");
  const nc = await requestManualCharge({ isOwner: true, workspaceId: "w", accountId: "a" }, "pack2", false, { rpc: m.rpc, pay: payOk, env: on });
  ok(!nc.ok && nc.error === "consent_required" && m.log.length === 0 && paid.length === 0, "동의 없는 수동 충전은 DB 도 PayApp 도 부르지 않는다");
  const or = await requestManualCharge({ isOwner: true, workspaceId: "w", accountId: "a" }, "pack2", true, { rpc: m.rpc, pay: payOk, env: on });
  ok(or.ok && m.log[0].a.p_auto === false && m.log[0].a.p_actor === "a" && m.log[0].a.p_consent_version === CONSENT_VERSION && paid.length === 1, "소유자의 수동 충전은 같은 경로로 결제한다");
  // 카드 결제: 가짜 rpc 와 가짜 billPay. 실제 PayApp 은 부르지 않는다.
  const kenv = { ...keys, PAYAPP_ENABLED: "1", BUSINESS_PAY_ENABLED: "1" };
  const noCharge = (async () => ({ ok: true as const })) as never;
  const card = [{ enc_bill: encryptBill("BILLKEY", kenv), buyer_phone: "01012345678" }];
  const mkb = (pay: (a: { encBill: string; price: number }) => unknown, due = [{ workspace_id: "w", cycle: "2027-01-31" }], begin: unknown = { id: "p1", amount: 42900 }) => {
    const log: { fn: string; args: Record<string, unknown> }[] = []; const billed: unknown[] = [];
    const rpc = async (fn: string, args: Record<string, unknown>) => { log.push({ fn, args }); return (fn === "business_charge_due" ? due : fn === "business_charge_card" ? card : fn === "business_charge_begin" ? begin : fn === "credit_auto_charge_due" ? [] : 0) as never; };
    const bp = (async (a: { encBill: string; price: number }) => { billed.push(a); log.push({ fn: "billPay", args: {} }); return pay(a); }) as never;
    return { log, billed, run: () => runBilling({ rpc, charge: noCharge, billPay: bp, env: kenv }) };
  };
  let t = mkb(() => ({ ok: true, mul_no: "m9", receiptUrl: "", price: "42900" }));
  let r2 = await t.run();
  ok(!r2.skipped && r2.business.paid === 1, "정기 작업이 갱신 대상을 결제한다");
  ok((t.billed[0] as { encBill: string; price: number }).encBill === "BILLKEY" && (t.billed[0] as { price: number }).price === 42900, "복호화한 카드로, 금액은 DB(요금표)가 준 값으로 청구");
  ok(t.log.map((x) => x.fn).filter((f) => f.startsWith("business_charge_") && f !== "business_charge_due" && f !== "business_charge_card" || f === "billPay").join(",") === "business_charge_begin,billPay,business_charge_result", "요청 행, billPay, 결과 기록 순서")
  const res = t.log.find((x) => x.fn === "business_charge_result")!.args;
  ok(res.p_outcome === "paid" && res.p_mul_no === "m9", "성공 결과를 기록");
  t = mkb(() => ({ ok: false, error: "card_declined" }));
  r2 = await t.run();
  ok(!r2.skipped && r2.business.failed === 1 && t.log.find((x) => x.fn === "business_charge_result")!.args.p_outcome === "failed", "state=0 은 실패로 기록(유예와 재시도는 DB)");
  t = mkb(() => ({ ok: false, error: "payapp_network", unknown: true }));
  r2 = await t.run();
  ok(!r2.skipped && r2.business.unknown === 1 && t.log.find((x) => x.fn === "business_charge_result")!.args.p_outcome === "unknown", "응답 모름은 unknown 으로 기록하고 다시 부르지 않는다");
  ok(t.billed.length === 1, "billPay 는 한 번만");
  ok(t.log.find((x) => x.fn === "business_charge_begin")!.args.p_expected === 42900, "청구액 기대값을 DB 에 넘겨 요금표와 대조");
  t = mkb(() => ({ ok: true, mul_no: "x" }), [{ workspace_id: "w", cycle: "c" }], null);
  r2 = await t.run();
  ok(t.billed.length === 0 && !r2.skipped && r2.business.paid === 0, "같은 회차 행이 있으면(begin 이 null) 청구하지 않는다");
  t = mkb(() => ({ ok: true, mul_no: "x" }));
  const bad = { ...kenv, PAYAPP_BILLKEY_SECRET: "other" };
  await runBilling({ rpc: async (fn: string, a: Record<string, unknown>) => { t.log.push({ fn, args: a }); return (fn === "business_charge_due" ? [{ workspace_id: "w", cycle: "c" }] : fn === "business_charge_card" ? card : fn === "business_charge_begin" ? { id: "p", amount: 1 } : fn === "credit_auto_charge_due" ? [] : 0) as never; }, charge: noCharge, billPay: (async () => { t.billed.push(1); return { ok: true }; }) as never, env: bad });
  ok(t.billed.length === 0 && t.log.find((x) => x.fn === "business_charge_result")?.args.p_outcome === "failed", "카드 복호화 실패는 청구 없이 실패로 기록");
  // 첫 결제: 소유자만, 꺼지면 외부 호출 없음
  const { startBusinessPayment } = await import("../src/lib/billing");
  t = mkb(() => ({ ok: true, mul_no: "f1", receiptUrl: "", price: "" }));
  let consent = true;
  const mkd = { rpc: async (fn: string, a: Record<string, unknown>) => { t.log.push({ fn, args: a }); return (fn === "business_charge_card" ? card : fn === "business_charge_begin" ? { id: "p", amount: 42900 } : fn === "business_consent_get" ? consent : 0) as never; }, billPay: (async () => { t.billed.push(1); return { ok: true, mul_no: "f1", receiptUrl: "", price: "" }; }) as never, env: kenv };
  ok((await startBusinessPayment({ isOwner: false, workspaceId: "w" }, mkd)).error === "forbidden" && t.log.length === 0, "소유자가 아니면 거절, 호출 없음");
  ok((await startBusinessPayment({ isOwner: true, workspaceId: "w" }, { ...mkd, env: {} })).error === "flag_off" && t.log.length === 0, "플래그가 꺼지면 외부 호출 없음");
  ok((await startBusinessPayment({ isOwner: true, workspaceId: "w" }, { ...mkd, env: { ...kenv, BUSINESS_PAY_ENABLED: undefined } })).error === "flag_off" && t.log.length === 0, "BUSINESS_PAY_ENABLED 만 꺼져도 결제하지 않는다");
  consent = false; t.log.length = 0;
  ok((await startBusinessPayment({ isOwner: true, workspaceId: "w" }, mkd)).error === "consent_required" && t.billed.length === 0 && !t.log.some((x) => x.fn === "business_charge_begin"), "동의 기록이 없으면 결제하지 않는다");
  consent = true; t.log.length = 0;
  ok((await startBusinessPayment({ isOwner: true, workspaceId: "w" }, mkd)).ok === true && t.billed.length === 1 && String(t.log.find((x) => x.fn === "business_charge_begin")!.args.p_cycle).startsWith("init:"), "소유자 첫 결제 성공");
  // unknown 구분: 네트워크 오류와 state=0
  const { billPay: realPay } = await import("../src/lib/payapp");
  const p = { encBill: "e", goodname: "g", price: 1, phone: "01012345678" };
  const net = await realPay(p, kenv, (async () => { throw new Error("x"); }) as never);
  const st0 = await realPay(p, kenv, (async () => new Response("state=0&errorMessage=declined")) as never);
  const junk = await realPay(p, kenv, (async () => new Response("<html>502</html>")) as never);
  ok(!net.ok && net.unknown === true && !st0.ok && !st0.unknown && !junk.ok && junk.unknown === true, "네트워크 오류와 이상 응답은 결과 모름, state=0 만 확정 실패");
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
