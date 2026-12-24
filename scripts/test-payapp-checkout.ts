// 결제창 요청(payrequest) 시험: 가짜 rpc 와 가짜 PayApp 응답만 쓴다. 실행: npx -y tsx scripts/test-payapp-checkout.ts
import { requestCheckout } from "../src/lib/payapp-checkout";
import { requestPayment } from "../src/lib/payapp";
import { PACKS, BUSINESS_PLUS, CONSENT_VERSION } from "../src/lib/credit-pricing";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const env = { PAYAPP_LINKKEY: "K", PAYAPP_LINKVAL: "V", PAYAPP_USERID: "u", PAYAPP_REQUESTKEY: "R", PAYAPP_BILLKEY_SECRET: "B", PAYAPP_ENABLED: "1", CREDIT_PAY_ENABLED: "1" };
const ctx = { isOwner: true, workspaceId: "ws-id", accountId: "acc", wsSlug: "acme" };
const good = { pack: "pack2", phone: "010-1234-5678", consent: true };

ok(PACKS.map((p) => p.total).join() === "5390,24200,86240" && PACKS.map((p) => p.supply).join() === "4900,22000,78400" && BUSINESS_PLUS.total === 42900 && BUSINESS_PLUS.supply === 39000, "요금표 합계와 공급가");

(async () => {
  let rpcs: { fn: string; a: Record<string, unknown> }[] = [], fetches: URLSearchParams[] = [];
  let begin: unknown = { ok: true, payment_id: "pay1" };
  const rpc = (async (fn: string, a: Record<string, unknown>) => { rpcs.push({ fn, a }); return fn === "payment_checkout_begin" ? begin : null; }) as any;
  const fake = (body: string) => (async (_u: any, init: any) => { fetches.push(new URLSearchParams(init.body)); return new Response(body); }) as typeof fetch;
  const run = (c = ctx, a: any = good, e: Record<string, string | undefined> = env, body = "state=1&payurl=https%3A%2F%2Fpay%2Fx&mul_no=55") =>
    (rpcs = [], fetches = [], requestCheckout(c, a, { rpc, env: e, baseUrl: "https://q.test", pay: (x, ev) => requestPayment(x, ev, fake(body)) }));

  let r: any = await run();
  const f = fetches[0];
  ok(r.ok && r.payurl === "https://pay/x", "정상 요청은 payurl 을 돌려준다");
  ok(f.get("cmd") === "payrequest" && f.get("price") === "24200" && f.get("recvphone") === "01012345678" && f.get("returnurl") === "https://q.test/console/acme/settings/plan" && f.get("var1") === "ws-id:pack", "금액은 표에서, 번호는 숫자만, returnurl 은 요금제 화면");
  ok(rpcs[0].fn === "payment_checkout_begin" && rpcs[0].a.p_consent_version === CONSENT_VERSION && rpcs[0].a.p_account === "acc" && rpcs[1].fn === "payment_checkout_finish" && rpcs[1].a.p_mul_no === "55", "동의 판과 계정을 남기고 mul_no 를 기록");

  r = await run(ctx, { ...good, price: 1, amount: 1, credits: 9e9 });
  ok(r.ok && fetches[0].get("price") === "24200" && !JSON.stringify(rpcs).includes("9000000000"), "클라이언트가 보낸 금액과 크레딧은 무시");
  r = await run(ctx, { ...good, pack: "pack9" });
  ok(!r.ok && r.error === "unknown_pack" && !fetches.length && !rpcs.length, "모르는 묶음은 거절");
  r = await run(ctx, { ...good, consent: false });
  ok(!r.ok && r.error === "consent_required" && !fetches.length && !rpcs.length, "동의 없음은 거절");
  r = await run(ctx, { ...good, phone: "12345" });
  ok(!r.ok && r.error === "invalid_phone" && !fetches.length && !rpcs.length, "휴대전화 형식이 틀리면 거절");
  r = await run({ ...ctx, isOwner: false });
  ok(!r.ok && r.error === "forbidden" && !fetches.length && !rpcs.length, "소유자가 아니면 거절");
  begin = { ok: false, error: "business_required" };
  r = await run();
  ok(!r.ok && r.error === "business_required" && !fetches.length, "Free 이고 개별팩이 없으면 막고 오류 코드를 돌려준다");
  begin = { ok: true, payment_id: "pay1" };
  r = await run(ctx, good, { ...env, CREDIT_PAY_ENABLED: undefined });
  ok(!r.ok && r.error === "flag_off" && !fetches.length && !rpcs.length, "CREDIT_PAY_ENABLED 가 꺼지면 flag_off, 외부 호출 없음");
  r = await run(ctx, good, { ...env, PAYAPP_ENABLED: undefined });
  ok(!r.ok && r.error === "flag_off" && !fetches.length && !rpcs.length, "PAYAPP_ENABLED 가 꺼지면 flag_off, 외부 호출 없음");
  r = await run(ctx, good, env, "state=0&errorMessage=bad");
  ok(!r.ok && rpcs[1].fn === "payment_checkout_finish" && rpcs[1].a.p_mul_no === null, "PayApp 거절은 결제 행을 실패로 닫는다");
  console.log("ALL PASS");
})();
