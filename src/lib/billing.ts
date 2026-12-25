import { rpc } from "@/lib/db";
import { billPay, decryptBill, noticeVar1, payappEnabled, businessPayEnabled, businessPayAll, businessPayList } from "@/lib/payapp";
import { BUSINESS_PLUS } from "@/lib/credit-pricing";
import { chargeWithCard } from "@/lib/payapp-charge";
import { runPackRenewals } from "@/lib/pack-pay";
import { runCardDeletions } from "@/lib/payapp-card";

type Due = { workspace_id: string; pack_code: string; won: number; credits: number };
export type BillingDeps = {
  rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>;
  charge: typeof chargeWithCard;
  billPay: typeof billPay;
  env: Record<string, string | undefined>;
  baseUrl: string;
};

type Card = { enc_bill: string; buyer_phone: string | null };
type BizBegin = { id: string; amount: number } | null;
export type BizResult = "paid" | "failed" | "unknown" | "skipped";

// Business+ 카드 결제 한 번(첫 결제와 매달 결제 공통). 순서: (1) 결제 요청 행을 먼저 만든다(같은 회차 이중 청구 방지, 금액은 요금표에서 읽음) (2) billPay (3) 결과를 한 트랜잭션에 기록(활성화, 유예, 이벤트).
// 응답을 받지 못했거나 state 를 확인하지 못한 건(unknown)은 자동으로 다시 청구하지 않고 확인 대상으로 남긴다. 결과 기록 RPC 가 실패해도 행은 requested 로 남아 30분 뒤 unknown 이 된다.
export async function chargeBusiness(ws: string, cycle: string, d: Partial<BillingDeps> = {}): Promise<BizResult | "no_card"> {
  const env = d.env ?? process.env;
  if (!businessPayEnabled(env, ws)) return "skipped";
  const call = d.rpc ?? rpc;
  const card = (await call<Card[]>("business_charge_card", { p_ws: ws }))[0];
  if (!card) return "no_card";
  const b = await call<BizBegin>("business_charge_begin", { p_ws: ws, p_cycle: cycle, p_expected: BUSINESS_PLUS.total }); // 요금표(plans.price_won)가 이 값과 다르면 DB 가 null 을 돌려 청구하지 않는다
  if (!b) return "skipped";
  let outcome: "paid" | "failed" | "unknown" = "failed", mul = "", err = "";
  try {
    const r = await (d.billPay ?? billPay)({ encBill: decryptBill(card.enc_bill, env), goodname: "quiry Business+ 월 이용료", price: b.amount, phone: card.buyer_phone ?? "", feedbackUrl: `${d.baseUrl ?? env.PUBLIC_BASE_URL ?? ""}/api/payapp/notify`, var1: noticeVar1(ws, "business") }, env);
    if (r.ok) { outcome = "paid"; mul = r.mul_no; } else { outcome = r.unknown ? "unknown" : "failed"; err = r.error; }
  } catch (e) { err = e instanceof Error ? e.message : "error"; } // 복호화 실패 등: billPay 를 부르기 전이라 청구되지 않았다
  if (outcome === "unknown") console.error("[billing] 결과 모름, 확인 필요", ws, cycle, err);
  await call("business_charge_result", { p_pay: b.id, p_outcome: outcome, p_mul_no: mul || null, p_error: err || null });
  return outcome;
}

// 소유자가 결제 화면에서 시작하는 Business+ 첫 결제. 서버 액션이 isOwner 를 확인해 부른다. 등록한 카드가 없으면 no_card.
export async function startBusinessPayment(ctx: { isOwner: boolean; workspaceId: string }, d: Partial<BillingDeps> = {}) {
  if (!ctx.isOwner) return { ok: false as const, error: "forbidden" };
  const env = d.env ?? process.env;
  if (!businessPayEnabled(env, ctx.workspaceId)) return { ok: false as const, error: "flag_off" };
  // 월 결제에 동의한 기록이 있어야 한다(카드 등록 전에 받은 동의). 기록 함수가 없는 운영에서도 결제하지 않는다.
  const consented = await (d.rpc ?? rpc)<boolean>("business_consent_get", { p_ws: ctx.workspaceId }).catch(() => false);
  if (consented !== true) return { ok: false as const, error: "consent_required" };
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  // 동의 소진과 진행 중인 첫 결제 요청은 business_charge_begin(DB)이 잠금 안에서 다시 확인한다(한 동의는 첫 결제 한 번에만 쓴다).
  const r = await chargeBusiness(ctx.workspaceId, `init:${day}`, d);
  return r === "paid" ? { ok: true as const } : { ok: false as const, error: r === "skipped" ? "not_available" : r };
}

// 결제 정기 작업. PAYAPP_ENABLED 가 꺼져 있으면 DB 도 PayApp 도 부르지 않고 바로 돌아온다.
// 켜져 있으면: (1) 유예가 끝난 Business 를 free 로 내리고 (2) 자동 충전 대상에게 고른 묶음을 결제 요청한다(월 3회 상한과 급증 멈춤은 DB 함수가 판정).
// Business 매달 결제(등록한 카드 billPay): plan_renews_at 이 된 Business 를 결제한다(해지 예약이 있으면 DB 가 제외). 실패(state=0)는 7일 유예로 잇고 유예 시작 + 1, 3, 5일에 다시 시도한다(첫 시도 포함 최대 4번). 유예가 끝나면 credit_billing_expire 가 Free 로 내린다.
// 자동 충전 결제는 등록한 카드로 billPay 한다(payapp-charge.ts). 카드가 없거나 이전 청구가 정해지지 않았으면 결제하지 않고 사유를 DB 가 남긴다.
export async function runBilling(d: Partial<BillingDeps> = {}) {
  const env = d.env ?? process.env;
  if (!payappEnabled(env)) return { skipped: true as const };
  const call = d.rpc ?? rpc;
  const charge = d.charge ?? chargeWithCard;
  const downgraded = await call<number>("credit_billing_expire", {});
  // 해지 예약일이 지난 Business 를 free 로 내린다. 해지 예약(plan_cancel_at)이 있는 워크스페이스는 매달 결제 대상에서 빠진다(결제 쪽은 plan_cancel_at is null 만 고른다).
  // 마이그레이션 20261225030000 이 없는 운영에서는 이 호출만 실패하고 나머지 작업은 이어진다.
  const cancelled = await call<number>("business_cancel_expire", {}).catch((e) => { console.error("[billing] cancel expire", e instanceof Error ? e.message : e); return 0; });
  // 개별팩 매달 결제와 유예 만료. 자체 플래그(PACK_PAY_ENABLED, PACK_PAY_WORKSPACES)가 꺼져 있거나 DB 함수가 없어도 아래 Business+ 결제와 자동 충전은 그대로 돈다.
  const packs = await runPackRenewals({ rpc: call, env, pay: d.billPay, baseUrl: d.baseUrl }).catch((e) => { console.error("[billing] pack", e instanceof Error ? e.message : "error"); return null; });
  const biz = { paid: 0, failed: 0, unknown: 0, due: 0 };
  // BUSINESS_PAY_ENABLED 가 꺼져 있으면(1단계) 매달 결제와 자동 충전은 DB 도 PayApp 도 부르지 않는다. 위의 강등은 그대로 돈다.
  const all = businessPayAll(env), only = businessPayList(env);
  if (!all && !only.length) return { skipped: false as const, downgraded, cancelled, business: biz, packs, due: 0, charged: 0 };
  try { // 마이그레이션이 없는 운영에서도 아래 자동 충전은 돌게 한다
    const bd = (await call<{ workspace_id: string; cycle: string }[]>("business_charge_due", {})).filter((x) => all || only.includes(x.workspace_id.toLowerCase()));
    biz.due = bd.length;
    for (const x of bd) {
      try { const r = await chargeBusiness(x.workspace_id, x.cycle, { ...d, rpc: call, env }); if (r === "paid" || r === "failed" || r === "unknown") biz[r]++; } catch (e) { console.error("[billing] business", x.workspace_id, e instanceof Error ? e.message : "error"); }
    }
  } catch (e) { console.error("[billing] business due", e instanceof Error ? e.message : "error"); }
  const due = await call<Due[]>("credit_auto_charge_due", all ? {} : { p_only: only });
  let charged = 0;
  for (const x of due) {
    const r = await charge({ ws: x.workspace_id, pack: x.pack_code, auto: true }, { env, baseUrl: d.baseUrl });
    if (!r.ok) { console.error("[billing] auto charge", x.workspace_id, r.error); continue; }
    charged++;
  }
  await runCardDeletions(null, { env, call }).catch((e) => console.error("[billing] 이전 카드 삭제", e instanceof Error ? e.message : "error")); // 카드 교체 뒤 이전 카드 삭제 재시도(마이그레이션이 없는 운영에서는 이 호출만 실패한다)
  return { skipped: false as const, downgraded, cancelled, business: biz, packs, due: due.length, charged };
}
