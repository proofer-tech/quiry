// 등록한 카드로 Business+ 첫 결제(startBusinessWithCard) 시험. 가짜 rpc(business_charge_begin 의 판정을 흉내냄)와 가짜 billPay 만 쓴다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-business-with-card.ts
import { startBusinessWithCard } from "../src/lib/business-start";
import { readCardSummaryFor } from "../src/lib/card-summary";
import { readFileSync } from "node:fs";
import { encryptBill } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const keys = { PAYAPP_LINKKEY: "K", PAYAPP_LINKVAL: "V", PAYAPP_USERID: "u", PAYAPP_REQUESTKEY: "R", PAYAPP_BILLKEY_SECRET: "B" };
const on = { ...keys, PAYAPP_ENABLED: "1", BUSINESS_PAY_ENABLED: "1" };
const enc = encryptBill("BILLKEY", on);
const ctx = { isOwner: true, workspaceId: "ws", accountId: "acc", plan: "free" };
// 가짜 DB: 동의 행(소진 여부), 진행 중 요청, plan. begin 은 DB 함수와 같은 규칙(소진 안 된 동의, 진행 중 없음, free).
const world = (hasCard = true) => {
  const s = { consents: [] as { used: boolean }[], inflight: false, plan: "free", calls: [] as string[], pays: 0, result: "paid" as "paid" | "failed" | "unknown" };
  const rpc = (async (fn: string, a: Record<string, unknown>) => {
    s.calls.push(fn);
    if (fn === "business_charge_card") return hasCard ? [{ enc_bill: enc, buyer_phone: "01012345678" }] : [];
    if (fn === "business_consent_record") { s.consents.push({ used: false }); return true; }
    if (fn === "business_consent_get") return s.consents.some((c) => !c.used);
    if (fn === "business_charge_begin") {
      if (s.plan !== "free" || !s.consents.some((c) => !c.used) || s.inflight) return null;
      s.inflight = true; return { id: "p" + s.calls.length, amount: 42900 };
    }
    if (fn === "business_charge_result") {
      s.inflight = s.result === "unknown";
      if (a.p_outcome === "paid") { s.plan = "business"; s.consents.forEach((c) => (c.used = true)); }
      return a.p_outcome;
    }
    return null;
  }) as never;
  const billPay = (async () => { s.pays++; return s.result === "paid" ? { ok: true as const, mul_no: "M" } : { ok: false as const, error: "x", unknown: s.result === "unknown" }; }) as never;
  const run = (c = ctx, consent = true, env: Record<string, string | undefined> = on) => startBusinessWithCard({ ...c, plan: s.plan }, { consent }, { rpc, billPay, env, baseUrl: "https://q.test" });
  return { s, run };
};
(async () => {
  let w = world(); let r: any = await w.run();
  ok(r.ok && w.s.pays === 1 && w.s.plan === "business", "카드 있음: 결제 한 건, Business 로 켜진다");
  r = await w.run();
  ok(r.error === "already_business" && w.s.pays === 1, "두 번 누름: 두 번째는 결제 없음");
  // 두 탭 동시: plan 이 아직 free 인 채로 둘 다 들어온다
  w = world(); const [a, b] = await Promise.all([w.run(), w.run()]);
  ok(w.s.pays === 1 && [a, b].filter((x: any) => x.ok).length === 1, "두 탭 동시: 결제는 한 건");
  // 취소(환불) 뒤: free 로 돌아가도 소진된 동의로는 결제 안 됨. 새로고침/열린 화면이 부르는 begin 계열 호출(동의 기록 없이 startBusinessPayment)도 막힌다.
  const { startBusinessPayment } = await import("../src/lib/billing");
  w = world(); await w.run(); w.s.plan = "free";
  // 취소 뒤 동의 없이 begin 을 직접 부르면 null(=결제 없음): 가짜 DB 규칙으로 확인
  ok(!w.s.consents.some((c) => !c.used), "취소 뒤 소진되지 않은 동의가 없다");
  const beforePays = w.s.pays;
  r = await startBusinessPayment({ isOwner: true, workspaceId: "ws" }, { rpc: (async (fn: string, x: Record<string, unknown>) => (w.s.calls.push(fn), fn === "business_consent_get" ? w.s.consents.some((c) => !c.used) : fn === "business_charge_card" ? [{ enc_bill: enc, buyer_phone: "" }] : fn === "business_charge_begin" ? (w.s.consents.some((c) => !c.used) ? { id: "x", amount: 42900 } : null) : null)) as never, billPay: (async () => { w.s.pays++; return { ok: true as const, mul_no: "M" }; }) as never, env: on });
  ok(!r.ok && w.s.pays === beforePays, "취소 뒤 새로고침이나 열린 화면의 재시도는 결제하지 않는다");
  w = world(); r = await w.run(ctx, false);
  ok(r.error === "consent_required" && !w.s.calls.length, "동의 없음: 외부 호출 0");
  w = world(); r = await w.run({ ...ctx, isOwner: false });
  ok(r.error === "forbidden" && !w.s.calls.length, "소유자 아님");
  w = world(); r = await w.run(ctx, true, { ...on, BUSINESS_PAY_ENABLED: undefined });
  ok(r.error === "flag_off" && !w.s.calls.length, "플래그 꺼짐");
  w = world(false); r = await w.run();
  ok(r.error === "no_card" && !w.s.consents.length && w.s.pays === 0, "카드 없음: no_card, 동의도 결제도 없다");
  w = world(); w.s.result = "failed"; r = await w.run();
  ok(r.error === "failed" && w.s.pays === 1 && w.s.plan === "free", "결제 실패: failed");
  w = world(); w.s.result = "unknown"; r = await w.run();
  ok(r.error === "unknown" && w.s.pays === 1, "결과 모름: unknown");
  r = await w.run();
  ok(!r.ok && w.s.pays === 1, "unknown 뒤 다시 눌러도 결제는 한 건");
  // 카드 요약에 encBill 이 없다
  const sum = await readCardSummaryFor(true, "ws", async () => ({ card_name: "신한", card_mask: "1234-****", enc_bill: enc } as never));
  ok(!!sum && !JSON.stringify(sum).includes(enc) && !("enc_bill" in sum) && !("encBill" in sum) && sum.name === "신한", "카드 요약에 encBill 이 없다");
  ok((await readCardSummaryFor(false, "ws", async () => ({ card_name: "a", card_mask: "b" }))) === null, "소유자가 아니면 요약 없음");
  ok(!/enc_bill/.test(readFileSync("src/lib/card-summary.ts", "utf8").split("\n").filter((l: string) => l.includes(".select(")).join("")), "조회 컬럼 목록에 enc_bill 이 없다");
})();
