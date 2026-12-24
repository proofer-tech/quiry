import { rpc, db } from "./db";
import { baseUrl } from "./base-url";
import { CONSENT_VERSION, packByCode } from "./credit-pricing";
import { payappEnabled, requestPayment } from "./payapp";

type Env = Record<string, string | undefined>;
export type CheckoutDeps = { rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>; pay: typeof requestPayment; env: Env; baseUrl: string };
export type CheckoutResult = { ok: false; error: string } | { ok: true; payurl: string; paymentId: string };
type Begin = { ok: false; error: string } | { ok: true; payment_id: string };

// 카드 등록 없이 결제창으로 크레딧 묶음을 한 번 결제한다. 소유자만, 금액과 크레딧은 묶음 코드로 표에서 찾고 클라이언트 값은 받지 않는다.
// 이 함수는 지급하지 않는다. 지급은 PayApp 통보(payapp_process)가 한다.
export async function requestCheckout(
  ctx: { isOwner: boolean; workspaceId: string; accountId: string; wsSlug: string },
  a: { pack: string; phone: string; consent: boolean },
  d: Partial<CheckoutDeps> = {},
): Promise<CheckoutResult> {
  const env = d.env ?? process.env;
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (env.CREDIT_PAY_ENABLED !== "1" || !payappEnabled(env)) return { ok: false, error: "flag_off" };
  const pack = packByCode(a.pack);
  if (!pack) return { ok: false, error: "unknown_pack" };
  if (a.consent !== true) return { ok: false, error: "consent_required" };
  const phone = String(a.phone ?? "").replace(/[-\s]/g, "");
  if (!/^01[016789]\d{7,8}$/.test(phone)) return { ok: false, error: "invalid_phone" };
  const call = d.rpc ?? rpc;
  const b = await call<Begin>("payment_checkout_begin", { p_ws: ctx.workspaceId, p_pack: pack.code, p_account: ctx.accountId, p_consent_version: CONSENT_VERSION }).catch(() => null);
  if (!b) return { ok: false, error: "checkout_unavailable" };
  if (!b.ok) return b;
  const base = d.baseUrl ?? baseUrl();
  const r = await (d.pay ?? requestPayment)({
    ws: ctx.workspaceId, kind: "pack", goodname: `quiry 크레딧 ${pack.credits.toLocaleString("ko-KR")}`, price: pack.total, phone,
    feedbackUrl: `${base}/api/payapp/notify`, returnUrl: `${base}/console/${ctx.wsSlug}/settings/plan`,
  }, env);
  const fin = (mul: string | null, err: string | null) => call("payment_checkout_finish", { p_payment: b.payment_id, p_mul_no: mul, p_error: err }).catch(() => null);
  if (!r.ok) { await fin(null, r.error); return { ok: false, error: r.error }; }
  if (!r.payurl || !r.mul_no) { await fin(null, "no_payurl"); return { ok: false, error: "no_payurl" }; }
  await fin(r.mul_no, null);
  return { ok: true, payurl: r.payurl, paymentId: b.payment_id };
}

// 결제창에서 돌아온 화면이 결제 행의 상태를 읽는다. 잔액은 문의 접수나 발송으로도 바뀌므로 판단에 쓰지 않는다.
// 소유자만, 그리고 로그인 확인에서 정해진 워크스페이스의 행만 읽는다. 행 id 는 클라이언트가 보내도 워크스페이스가 다르면 못 찾는다.
export type PayStatus = "requested" | "paid" | "failed" | "cancelled" | "refunded";
export async function readPaymentStatus(
  ctx: { isOwner: boolean; workspaceId: string },
  paymentId: string,
  read: (id: string, ws: string) => Promise<string | null> = async (id, ws) =>
    ((await db().from("payments").select("status").eq("id", id).eq("workspace_id", ws).eq("kind", "pack").maybeSingle()).data as { status: string } | null)?.status ?? null,
): Promise<{ ok: false; error: string } | { ok: true; status: PayStatus }> {
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(paymentId))) return { ok: false, error: "not_found" };
  const s = await read(paymentId, ctx.workspaceId).catch(() => null);
  if (!s) return { ok: false, error: "not_found" };
  return { ok: true, status: s as PayStatus };
}
