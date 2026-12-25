import { db, rpc } from "./db";
import { baseUrl } from "./base-url";
import { PACK_CONSENT_VERSION } from "./credit-pricing";
import { billPay, billRequest, decryptBill, noticeVar1, packNoticeVar1, packPayEnabled } from "./payapp";

type Env = Record<string, string | undefined>;
export type PackDeps = {
  rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>;
  pay: typeof billPay;
  register: typeof billRequest;
  hasConsent: (ws: string) => Promise<boolean>;
  env: Env;
  baseUrl: string;
};
type Ctx = { isOwner: boolean; workspaceId: string; accountId: string; wsSlug?: string };
type Err = { ok: false; error: string };
type Begin = { id: string | null; activated: boolean; amount: number; mode: "start" | "add"; packs: string[] } | null;

// 개별팩 결제 서버. Business+ 시작(business-start.ts, billing.ts)과 같은 순서다: 소유자, 플래그, 동의, 카드 -> 결제 행 먼저 -> billPay -> 결과 기록.
// 금액은 어디서도 받지 않고 DB 요금표가 계산한다. 앱이 아는 금액(expected, 합계 VAT 포함)이 DB 계산과 다르면 청구하지 않는다.
const packList = (x: unknown) => Array.isArray(x) ? [...new Set(x.map(String))].filter(Boolean) : [];
const defaultConsent = async (ws: string) => {
  const r = await db().from("business_consents").select("id").eq("workspace_id", ws).eq("version", PACK_CONSENT_VERSION).limit(1);
  return !r.error && (r.data ?? []).length > 0;
};

// 1단계: 동의를 기록하고, 등록한 카드가 없으면 카드 등록 결제창 주소를 돌려준다. 카드가 있으면 payurl 없이 ok 만 돌려주고 화면이 곧바로 결제를 요청한다.
export async function startPackSignup(ctx: Ctx, a: { buyerName: string; buyerPhone: string; consent: boolean }, d: Partial<PackDeps> = {}): Promise<Err | { ok: true; payurl: string | null }> {
  const env = d.env ?? process.env, call = d.rpc ?? rpc;
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (!packPayEnabled(env)) return { ok: false, error: "flag_off" };
  if (a.consent !== true) return { ok: false, error: "consent_required" };
  const ok = await call<boolean>("business_consent_record", { p_ws: ctx.workspaceId, p_account: ctx.accountId, p_version: PACK_CONSENT_VERSION }).catch(() => false);
  if (ok !== true) return { ok: false, error: "unavailable" };
  const card = await call<unknown[]>("business_charge_card", { p_ws: ctx.workspaceId }).catch(() => null);
  if (card === null) return { ok: false, error: "unavailable" };
  if (card[0]) return { ok: true, payurl: null };
  const phone = String(a.buyerPhone ?? "").replace(/[-\s]/g, "");
  const name = String(a.buyerName ?? "").trim();
  if (!name || !/^01[016789]\d{7,8}$/.test(phone)) return { ok: false, error: "invalid_buyer" };
  const r = await (d.register ?? billRequest)({ buyerName: name, buyerPhone: phone, feedbackUrl: `${d.baseUrl ?? baseUrl()}/api/payapp/notify`, returnUrl: `${d.baseUrl ?? baseUrl()}/console/${ctx.wsSlug}/settings/plan`, var1: noticeVar1(ctx.workspaceId, "card") }, env);
  return r.ok ? { ok: true, payurl: r.payurl } : { ok: false, error: r.error };
}

// 2단계(첫 시작과 더하기 공통): 등록한 카드로 billPay. 첫 시작인지 더하기인지는 DB 가 정한다.
// 결과를 모르는 응답(unknown)은 실패로 처리하지 않고 다시 청구하지 않는다. 같은 버튼 두 번은 같은 회차 행이 막아 null 이 된다(already_requested).
export async function chargePacks(ctx: Ctx, a: { packs: string[]; expected: number }, d: Partial<PackDeps> = {}): Promise<Err | { ok: true; status: "paid" | "activated"; amount: number }> {
  const env = d.env ?? process.env, call = d.rpc ?? rpc;
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (!packPayEnabled(env)) return { ok: false, error: "flag_off" };
  const packs = packList(a.packs);
  if (!packs.length || !Number.isInteger(a.expected) || a.expected < 0) return { ok: false, error: "invalid_request" };
  if ((await (d.hasConsent ?? defaultConsent)(ctx.workspaceId).catch(() => false)) !== true) return { ok: false, error: "consent_required" };
  const card = (await call<{ enc_bill: string; buyer_phone: string | null }[]>("business_charge_card", { p_ws: ctx.workspaceId }))[0];
  if (!card) return { ok: false, error: "no_card" };
  const b = await call<Begin>("app_pack_charge_begin", { p_ws: ctx.workspaceId, p_packs: packs, p_expected: a.expected });
  if (!b) return { ok: false, error: "not_available" }; // 금액 불일치, Free 아님, 이미 켠 팩, 같은 회차 진행 중
  if (b.activated || !b.id) return { ok: true, status: "activated", amount: b.amount }; // 최소 결제 금액 미만 더하기: 결제 없이 켰다
  let outcome: "paid" | "failed" | "unknown" = "failed", mul = "", err = "";
  try {
    const r = await (d.pay ?? billPay)({ encBill: decryptBill(card.enc_bill, env), goodname: `quiry 개별팩 ${b.packs.join(", ")}`, price: b.amount, phone: card.buyer_phone ?? "", feedbackUrl: `${d.baseUrl ?? env.PUBLIC_BASE_URL ?? ""}/api/payapp/notify`, var1: packNoticeVar1(ctx.workspaceId, b.id) }, env);
    if (r.ok) { outcome = "paid"; mul = r.mul_no; } else { outcome = r.unknown ? "unknown" : "failed"; err = r.error; }
  } catch (e) { err = e instanceof Error ? e.message : "error"; } // 복호화 실패 등은 billPay 전이라 청구되지 않았다
  if (outcome === "unknown") console.error("[pack-pay] 결과 모름, 확인 필요", ctx.workspaceId, b.id);
  await call("app_pack_charge_result", { p_pay: b.id, p_outcome: outcome, p_mul_no: mul || null, p_error: err || null }).catch((e) => console.error("[pack-pay] 결과 기록 실패", b.id, e instanceof Error ? e.message : "error"));
  return outcome === "paid" ? { ok: true, status: "paid", amount: b.amount } : { ok: false, error: outcome === "unknown" ? "unknown" : "failed" };
}

// 빼기 예약과 되돌리기. DB 안에서만 일하고 PayApp 을 부르지 않는다. 함수는 5faaf51f 가 만든다(app_pack_remove_schedule, app_pack_remove_undo).
export async function schedulePackRemoval(ctx: Ctx, packs: string[], d: Partial<PackDeps> = {}): Promise<Err | { ok: true }> { return removal(ctx, packs, "app_pack_remove_schedule", "scheduled", d); }
export async function undoPackRemoval(ctx: Ctx, packs: string[], d: Partial<PackDeps> = {}): Promise<Err | { ok: true }> { return removal(ctx, packs, "app_pack_remove_undo", "undone", d); }
async function removal(ctx: Ctx, packs: string[], fn: string, want: string, d: Partial<PackDeps>): Promise<Err | { ok: true }> {
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  const list = packList(packs);
  if (!list.length) return { ok: false, error: "invalid_request" };
  const r = await (d.rpc ?? rpc)<string>(fn, { p_ws: ctx.workspaceId, p_packs: list, p_actor: ctx.accountId });
  return r === want || r === "already" ? { ok: true } : { ok: false, error: String(r) };
}
