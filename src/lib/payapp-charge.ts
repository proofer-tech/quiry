import { rpc } from "./db";
import { CONSENT_VERSION } from "./credit-pricing";
import { billPay, decryptBill, noticeVar1, businessPayEnabled } from "./payapp";

type Env = Record<string, string | undefined>;
export type ChargeDeps = {
  rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>;
  pay: typeof billPay;
  env: Env;
  baseUrl: string;
};
type Begin = { ok: false; error: string } | { ok: true; payment_id: string; enc_bill: string; phone: string | null; amount: number; credits: number };
export type ChargeResult = { ok: false; error: string } | { ok: true; mulNo: string; paymentId: string };

// 등록한 카드(billPay)로 크레딧 묶음 한 건을 청구한다. 자동 충전과 소유자의 수동 충전이 같은 경로다.
// 순서: 결제 행을 먼저 만들고(payment_charge_begin, 이전 청구가 정해지지 않았으면 거절) -> PayApp 호출 -> 결과 기록(payment_charge_finish, 같은 트랜잭션에서 이벤트).
// 응답을 못 받은 호출(네트워크 오류)은 실패가 아니라 unknown 으로 남기고 다시 청구하지 않는다. 지급은 PayApp 통보(payapp_process)가 한다.
export async function chargeWithCard(a: { ws: string; pack: string; auto: boolean; actor?: string; consentVersion?: string }, d: Partial<ChargeDeps> = {}): Promise<ChargeResult> {
  const env = d.env ?? process.env;
  if (!businessPayEnabled(env, a.ws)) return { ok: false, error: "flag_off" };
  const call = d.rpc ?? rpc;
  const pay = d.pay ?? billPay;
  const b = await call<Begin>("payment_charge_begin", { p_ws: a.ws, p_pack: a.pack, p_auto: a.auto, p_actor: a.actor ?? null, p_consent_version: a.auto ? null : a.consentVersion ?? null });
  if (!b.ok) return b;
  const fin = (result: "sent" | "failed" | "unknown", mulNo: string | null, error: string | null) =>
    call("payment_charge_finish", { p_payment: b.payment_id, p_result: result, p_mul_no: mulNo, p_error: error, p_actor: a.actor ?? null });
  let enc: string;
  try { enc = decryptBill(b.enc_bill, env); } catch { await fin("failed", null, "card_unreadable"); return { ok: false, error: "card_unreadable" }; }
  const r = await pay({
    encBill: enc, goodname: `quiry 크레딧 ${b.credits.toLocaleString("ko-KR")}`, price: b.amount, phone: b.phone ?? "",
    feedbackUrl: `${d.baseUrl ?? env.PUBLIC_BASE_URL ?? ""}/api/payapp/notify`, var1: noticeVar1(a.ws, "pack"),
  }, env);
  if (!r.ok) {
    // unknown 은 요청이 닿았는지, 결제가 됐는지 모르는 경우다(네트워크 오류, 빈 본문이나 깨진 본문). state=0 거절만 failed 다.
    await fin(r.unknown ? "unknown" : "failed", null, r.error);
    return { ok: false, error: r.error };
  }
  if (!r.mul_no) { await fin("unknown", null, "no_mul_no"); return { ok: false, error: "no_mul_no" }; }
  await fin("sent", r.mul_no, null);
  return { ok: true, mulNo: r.mul_no, paymentId: b.payment_id };
}

// 소유자만 부르는 수동 충전. 소유자가 아니면 DB 도 PayApp 도 부르지 않고 거절한다.
// 동의 판은 서버 상수(CONSENT_VERSION)를 쓰고 클라이언트는 동의 여부만 넘긴다. 동의가 없으면 DB 도 PayApp 도 부르지 않는다.
export async function requestManualCharge(ctx: { isOwner: boolean; workspaceId: string; accountId: string }, pack: string, consent: boolean, d: Partial<ChargeDeps> = {}): Promise<ChargeResult> {
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (consent !== true) return { ok: false, error: "consent_required" };
  return chargeWithCard({ ws: ctx.workspaceId, pack, auto: false, actor: ctx.accountId, consentVersion: CONSENT_VERSION }, d);
}
