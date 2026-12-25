// 개별팩 결제 열림 판정과 정기 작업의 목록 청구 시험(DB 도 PayApp 도 가짜). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-pack-pay-flag.ts
import { packPayEnabled, packPayList, businessPayList, encryptBill } from "../src/lib/payapp";
import { runPackRenewals } from "../src/lib/pack-pay";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const keys = { PAYAPP_LINKKEY: "K", PAYAPP_LINKVAL: "V", PAYAPP_USERID: "u", PAYAPP_REQUESTKEY: "R", PAYAPP_BILLKEY_SECRET: "B", PAYAPP_ENABLED: "1" };
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", C = "33333333-3333-4333-8333-333333333333";
(async () => {
  const all = { ...keys, PACK_PAY_ENABLED: "1" };
  ok(packPayEnabled(all, C) && packPayEnabled(all) && !packPayEnabled({ ...all, PAYAPP_ENABLED: undefined }, C), "전체 열림(PAYAPP 꺼지면 닫힘)");
  const L = { ...keys, PACK_PAY_WORKSPACES: ` ${A.toUpperCase()} , ${B} ` };
  ok(packPayEnabled(L, A) && packPayEnabled(L, B) && !packPayEnabled(L, C) && !packPayEnabled(L), "목록에 있음, 없음, 워크스페이스 없음");
  ok(!packPayEnabled({ ...L, PAYAPP_ENABLED: undefined }, A), "목록에 있어도 PAYAPP 꺼지면 닫힘");
  ok(!packPayEnabled(keys, A) && !packPayEnabled({ ...keys, PACK_PAY_WORKSPACES: "" }, A) && !packPayEnabled({ ...keys, PACK_PAY_WORKSPACES: " , " }, A), "값 없음, 비어 있음");
  ok(packPayList({ PACK_PAY_WORKSPACES: "none" }).length === 0 && !packPayEnabled({ ...keys, PACK_PAY_WORKSPACES: "none" }, "none"), "none 은 빈 목록");
  ok(packPayList({ PACK_PAY_WORKSPACES: `none,bad,${A},1234` }).join() === A && businessPayList({ BUSINESS_PAY_WORKSPACES: `none, ${B},x` }).join() === B && businessPayList({ BUSINESS_PAY_WORKSPACES: "none" }).length === 0, "잘못된 값은 버리고 올바른 값만 남는다(두 목록 모두)");

  // 정기 작업: 목록만 열림 -> 목록 안만 청구
  let calls: string[] = [], pays: string[] = [];
  const rpc = (async (fn: string, a: Record<string, unknown>) => {
    calls.push(fn);
    if (fn === "app_pack_charge_due") return [A, C].map((w) => ({ workspace_id: w, cycle: "packrenew:2027-02-10", attempt: 1 }));
    if (fn === "business_charge_card") return [{ enc_bill: encryptBill("BILL", L), buyer_phone: "01012345678" }];
    if (fn === "app_pack_renew_begin") return { id: "r-" + a.p_ws, amount: 16390, packs: ["form"] };
    return 0;
  }) as never;
  const pay = (async (x: Record<string, unknown>) => { pays.push(String(x.var1)); return { ok: true as const, mul_no: "m", receiptUrl: "", price: String(x.price) }; }) as never;
  const prices = (async () => ({ form: 14900 })) as never;
  let q: any = await runPackRenewals({ rpc, env: L, pay, prices, baseUrl: "https://q.test" });
  ok(q.due === 1 && q.paid === 1 && pays.length === 1 && pays[0].startsWith(A + ":") && calls.includes("app_pack_billing_expire"), "정기 작업은 목록 밖(C)을 청구하지 않는다");
  calls = []; pays = [];
  q = await runPackRenewals({ rpc, env: { ...keys, PACK_PAY_WORKSPACES: "none" }, pay, prices });
  ok(q === null && !calls.length && !pays.length, "목록이 비어 있으면 DB 도 PayApp 도 부르지 않는다");
  q = await runPackRenewals({ rpc, env: { ...L, PAYAPP_ENABLED: undefined }, pay, prices });
  ok(q === null && !calls.length, "PAYAPP 꺼지면 부르지 않는다");
  q = await runPackRenewals({ rpc, env: { ...keys, PACK_PAY_ENABLED: "1" }, pay, prices, baseUrl: "https://q.test" });
  ok(q.due === 2 && pays.length === 2, "전체 열림이면 모두 청구한다");
})();
