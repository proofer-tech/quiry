// QA 0092ace0: 전역 fetch 가로채기. supabase rpc/rest 와 PayApp 호출을 모두 여기서 본다.
import { createHash } from "node:crypto";
type Call = { url: string; method: string; body: string };
const calls: Call[] = [];
let handler: (c: Call) => Response = () => new Response("[]", { headers: { "content-type": "application/json" } });
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  const url = typeof u === "string" ? u : u instanceof URL ? u.href : (u as Request).url;
  const body = init?.body == null ? "" : init.body instanceof URLSearchParams ? init.body.toString() : String(init.body);
  const c = { url, method: init?.method ?? "GET", body }; calls.push(c); return handler(c);
}) as typeof fetch;
process.env.SUPABASE_URL = "http://sb.local"; process.env.SUPABASE_SECRET_KEY = "sk"; process.env.PUBLIC_BASE_URL = "https://q.test";
const J = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
const payapp = () => calls.filter((c) => c.url.includes("payapp.kr"));
const rpcs = () => calls.filter((c) => c.url.includes("/rpc/")).map((c) => c.url.split("/rpc/")[1]);
let fails = 0;
const ok = (c: boolean, m: string, extra = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", m, extra); };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const keys = { PAYAPP_USERID: "u1", PAYAPP_LINKKEY: "LK", PAYAPP_LINKVAL: "LV", PAYAPP_REQUESTKEY: "RK", PAYAPP_BILLKEY_SECRET: "BS" };

(async () => {
  const P = await import("../../src/lib/payapp");
  const B = await import("../../src/lib/billing");
  const CH = await import("../../src/lib/payapp-charge");
  const CARD = await import("../../src/lib/payapp-card");
  const BC = await import("../../src/lib/billing-cancel");
  const own = { isOwner: true, workspaceId: "11111111-1111-1111-1111-111111111111", accountId: "a1" };
  const enc = P.encryptBill("PLAINBILL", keys);

  // APP1 플래그 꺼짐: 키 전부 있어도 PAYAPP_ENABLED 없으면 외부 호출 0
  for (const [name, env] of [["키 없음", {}], ["키 있고 ENABLED 없음", keys], ["ENABLED=0", { ...keys, PAYAPP_ENABLED: "0" }], ["REQUESTKEY 없음", { ...keys, PAYAPP_ENABLED: "1", BUSINESS_PAY_ENABLED: "1", PAYAPP_REQUESTKEY: "" }]] as const) {
    calls.length = 0;
    Object.assign(process.env, { PAYAPP_ENABLED: "", BUSINESS_PAY_ENABLED: "" });
    const rs = [
      await B.runBilling({ env }),
      await CH.chargeWithCard({ ws: own.workspaceId, pack: "pack2", auto: false }, { env }),
      await CARD.requestCardRegistration(own, { buyerName: "홍", buyerPhone: "01012345678" }, env),
      await B.startBusinessPayment(own, { env }),
      await BC.deleteCard(own, env, fetch, undefined, async () => enc),
      await P.billPay({ encBill: "x", goodname: "g", price: 1, phone: "010" }, env),
      await P.billDelete({ encBill: "x" }, env),
      await P.billRequest({ buyerName: "a", buyerPhone: "010", feedbackUrl: "f" }, env),
      await P.requestPayment({ ws: "w", kind: "pack", goodname: "g", price: 1, phone: "010", feedbackUrl: "f" }, env),
    ];
    ok(calls.length === 0, `APP1 플래그 꺼짐(${name}): 결제 함수 9개 호출 뒤 fetch ${calls.length}건`, JSON.stringify(rs.map((r) => (r as { error?: string; skipped?: boolean }).error ?? (r as { skipped?: boolean }).skipped)));
  }

  // APP2 PAYAPP 켜짐, BUSINESS_PAY 꺼짐: runBilling 은 강등 두 RPC 만, PayApp 0
  calls.length = 0; handler = (c) => J(c.url.includes("/rpc/") ? 0 : []);
  const r2 = await B.runBilling({ env: { ...keys, PAYAPP_ENABLED: "1" } });
  ok(payapp().length === 0 && rpcs().join(",") === "credit_billing_expire,business_cancel_expire", "APP2 BUSINESS_PAY 꺼짐: runBilling RPC 는 강등 둘뿐, PayApp 0", rpcs().join(","));
  calls.length = 0;
  const c2 = await CH.chargeWithCard({ ws: own.workspaceId, pack: "pack2", auto: false }, { env: { ...keys, PAYAPP_ENABLED: "1" } });
  ok(!c2.ok && c2.error === "flag_off" && calls.length === 0, "APP2b BUSINESS_PAY 꺼짐: 수동 충전 flag_off, fetch 0");
  void r2;

  // APP3 소유자 아님: DB 도 PayApp 도 0
  const on = { ...keys, PAYAPP_ENABLED: "1", BUSINESS_PAY_ENABLED: "1" };
  const other = { ...own, isOwner: false };
  calls.length = 0;
  const r3 = [
    await CARD.requestCardRegistration(other, { buyerName: "홍", buyerPhone: "01012345678" }, on),
    await CH.requestManualCharge(other, "pack2", true, { env: on }),
    await B.startBusinessPayment(other, { env: on }),
    await BC.scheduleCancel(other), await BC.undoCancel(other), await BC.deleteCard(other, on), await BC.billingStatus(other),
  ];
  ok(r3.every((r) => !r.ok && (r as { error: string }).error === "forbidden") && calls.length === 0, `APP3 소유자 아님 7개 경로 모두 forbidden, fetch ${calls.length}건`);

  // APP4 billPay 요청 본문
  calls.length = 0; handler = () => new Response("state=1&mul_no=M1&CSTURL=x&price=24200");
  const t0 = Date.now();
  await P.billPay({ encBill: "EB", goodname: "g", price: 24200, phone: "01012345678", feedbackUrl: "https://q.test/api/payapp/notify", var1: "w:pack" }, on);
  const q = new URLSearchParams(payapp()[0].body);
  const rd = q.get("requestdate") ?? "";
  const kst = new Date(t0 + 9 * 3600e3).toISOString().replace(/\D/g, "").slice(0, 14);
  ok(payapp()[0].url === "https://api.payapp.kr/oapi/v2", "APP4a billPay 주소 v2", payapp()[0].url);
  ok(q.get("hash") === sha("u1" + rd + "RK") && Math.abs(Number(rd) - Number(kst)) <= 1, "APP4b hash = sha256(userid+requestdate+requestkey), requestdate 는 KST 현재", rd + " vs " + kst);
  ok(q.get("recvphone") === "01012345678" && q.get("checkretry") === "y" && q.get("cmd") === "billPay" && !q.has("linkval") && q.get("price") === "24200", "APP4c recvphone, checkretry=y, linkval 미전송", [...q.keys()].join(","));
  calls.length = 0;
  const rp = await P.billPay({ encBill: "EB", goodname: "g", price: 1, phone: "" }, on);
  ok(!rp.ok && rp.error === "recvphone_required" && calls.length === 0, "APP4d 전화번호가 비면 요청하지 않는다");
  calls.length = 0;
  await P.requestPayment({ ws: "w", kind: "pack", goodname: "g", price: 5390, phone: "010", feedbackUrl: "f" }, on);
  ok(new URLSearchParams(payapp()[0].body).get("checkretry") === "y", "APP4e payrequest 도 checkretry=y");
  handler = () => new Response("state=0&errorMessage=bad%20EB%20LK%20RK");
  const leak = await P.billPay({ encBill: "EB", goodname: "g", price: 1, phone: "010" }, on);
  ok(!leak.ok && !/EB|LK|RK/.test(leak.error), "APP4f 오류 메시지에 encBill, linkkey, requestkey 가 가려진다", !leak.ok ? leak.error : "");

  // APP5 Business 결과 분류: state=0 failed, 네트워크 오류 unknown, 응답 이상 unknown
  const bizRpc = (log: string[]) => (async (fn: string, a: Record<string, unknown>) => { log.push(fn + (fn === "business_charge_result" ? ":" + a.p_outcome : "")); if (fn === "business_charge_card") return [{ enc_bill: enc, buyer_phone: "01012345678" }]; if (fn === "business_charge_begin") return { id: "p1", amount: 42900 }; return "ok"; }) as never;
  for (const [name, h, want] of [["state=0", () => new Response("state=0&errorMessage=limit"), "failed"], ["네트워크 오류", () => { throw new Error("ECONNRESET"); }, "unknown"], ["응답 이상(빈 본문)", () => new Response(""), "unknown"], ["state=1", () => new Response("state=1&mul_no=MB"), "paid"]] as const) {
    const log: string[] = []; handler = h as never; calls.length = 0;
    const r = await B.chargeBusiness(own.workspaceId, "2027-01-25", { env: on, rpc: bizRpc(log) });
    const body = new URLSearchParams(payapp()[0]?.body ?? "");
    ok(r === want && log.at(-1) === "business_charge_result:" + want && log[1] === "business_charge_begin" && payapp().length === 1, `APP5 Business ${name} -> ${want}, 요청 행 먼저, PayApp 1회`, `${r} ${log.join(">")}`);
    if (name === "state=1") ok(body.get("price") === "42900" && body.get("encBill") === "PLAINBILL" && body.get("var1") === own.workspaceId + ":business", "APP5e 청구액 42900, 복호화한 encBill, var1=ws:business");
  }

  // APP6 충전 결과 분류(같은 기준인지)
  const chRpc = (log: string[]) => (async (fn: string, a: Record<string, unknown>) => { log.push(fn + (fn === "payment_charge_finish" ? ":" + a.p_result : "")); if (fn === "payment_charge_begin") return { ok: true, payment_id: "c1", enc_bill: enc, phone: "01012345678", amount: 24200, credits: 500000 }; return null; }) as never;
  for (const [name, h, want] of [["state=0", () => new Response("state=0&errorMessage=limit"), "failed"], ["네트워크 오류", () => { throw new Error("x"); }, "unknown"], ["응답 이상(빈 본문)", () => new Response(""), "unknown"], ["state=1", () => new Response("state=1&mul_no=MC"), "sent"]] as const) {
    const log: string[] = []; handler = h as never; calls.length = 0;
    await CH.chargeWithCard({ ws: own.workspaceId, pack: "pack2", auto: true }, { env: on, rpc: chRpc(log) });
    ok(log.at(-1) === "payment_charge_finish:" + want, `APP6 충전 ${name} -> ${want}`, log.join(">"));
  }

  // APP7 runBilling 마이그레이션 없음: business_charge_due 가 404 여도 자동 충전 단계는 돈다
  calls.length = 0;
  handler = (c) => c.url.endsWith("/rpc/business_charge_due") || c.url.endsWith("/rpc/business_cancel_expire") ? J({ code: "PGRST202", message: "Could not find the function" }, 404) : c.url.includes("/rpc/") ? J(c.url.endsWith("credit_auto_charge_due") ? [] : 0) : J([]);
  const r7 = await B.runBilling({ env: on });
  ok(rpcs().includes("credit_auto_charge_due") && !r7.skipped, "APP7 마이그레이션 미적용(함수 없음)에도 runBilling 이 끝까지 돈다", rpcs().join(","));

  // APP8 billingStatus 마이그레이션 없음(plan_cancel_at 열, 카드 표 없음)
  calls.length = 0;
  handler = (c) => {
    if (c.url.includes("/workspaces") && c.url.includes("plan_cancel_at")) return J({ code: "42703", message: "column workspaces.plan_cancel_at does not exist" }, 400);
    if (c.url.includes("/workspaces")) return J({ plan: "business", billing_state: "active", plan_renews_at: "2027-01-25", plan_grace_until: null });
    if (c.url.includes("/workspace_billing_cards")) return J({ code: "42P01", message: "relation does not exist" }, 404);
    if (c.url.includes("/payments")) return J([]);
    return J([]);
  };
  let r8: unknown; try { r8 = await BC.billingStatus(own); } catch (e) { r8 = "THROW " + (e as Error).message; }
  const s8 = r8 as { ok?: boolean; cancel_scheduled?: boolean; card?: { registered: boolean } };
  ok(!!s8.ok && s8.cancel_scheduled === false && s8.card?.registered === false, "APP8 마이그레이션 전 billingStatus 가 깨지지 않는다", JSON.stringify(r8));

  // APP9 카드 등록 요청 본문
  calls.length = 0; handler = () => new Response("state=1&payurl=https%3A%2F%2Fpayapp.kr%2Freg");
  const r9 = await CARD.requestCardRegistration(own, { buyerName: " 홍길동 ", buyerPhone: "010-1234-5678" }, on);
  const q9 = new URLSearchParams(payapp()[0].body);
  ok(r9.ok && q9.get("cmd") === "billRequest" && q9.get("buyerPhone") === "01012345678" && q9.get("var1") === own.workspaceId + ":card" && q9.get("feedbackurl")!.endsWith("/api/payapp/notify"), "APP9 billRequest: 전화 숫자만, var1=ws:card, 통보 주소", payapp()[0].body);

  console.log(fails ? `FAILS ${fails}` : "ALL PASS");
  process.exit(fails ? 1 : 0);
})();
