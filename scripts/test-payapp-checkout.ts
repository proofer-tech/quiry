// 결제창 요청(payrequest) 시험: 가짜 rpc 와 가짜 PayApp 응답만 쓴다. 실행: npx -y tsx scripts/test-payapp-checkout.ts
import { requestCheckout, readPaymentStatus } from "../src/lib/payapp-checkout";
import { requestPayment } from "../src/lib/payapp";
import { PACKS, payWaitState, BUSINESS_PLUS, CONSENT_VERSION } from "../src/lib/credit-pricing";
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
  r = await run();
  ok(r.ok && r.paymentId === "pay1", "결제창 요청은 결제 행 id 를 함께 돌려준다");
  const U = "11111111-1111-1111-1111-111111111111";
  const rd = (s: string | null) => async (id: string, ws: string) => (id === U && ws === "ws-id" ? s : null);
  const o = { isOwner: true, workspaceId: "ws-id" };
  ok(JSON.stringify(await readPaymentStatus(o, U, rd("paid"))) === '{"ok":true,"status":"paid"}', "행 상태 paid 를 읽는다");
  ok((await readPaymentStatus({ ...o, isOwner: false }, U, rd("paid")) as any).error === "forbidden", "소유자가 아니면 읽지 못한다");
  ok((await readPaymentStatus({ ...o, workspaceId: "other" }, U, rd("paid")) as any).error === "not_found", "다른 워크스페이스의 행은 찾지 못한다");
  ok((await readPaymentStatus(o, "../x", rd("paid")) as any).error === "not_found", "uuid 가 아닌 id 는 거절");
  // 통보가 먼저 와서 잔액에 이미 충전분이 있어도 행이 paid 이면 반영됨. 잔액은 인자에 없다
  ok(payWaitState("paid", 1000, 180000) === "done", "통보가 먼저 온 경우 paid 로 반영됨");
  // 기다리는 중 잔액이 줄어도 행이 requested 이면 계속 확인 중이다
  ok(payWaitState("requested", 1000, 180000) === "checking", "requested 는 잔액과 무관하게 확인 중");
  ok(payWaitState("requested", 181000, 180000) === "slow", "정해 둔 시간이 지나면 멈춘다");
  ok(payWaitState("cancelled", 1000, 180000) === "cancelled" && payWaitState("failed", 1000, 180000) === "failed", "취소와 실패는 그에 맞는 상태");
  console.log("ALL PASS");
})();
