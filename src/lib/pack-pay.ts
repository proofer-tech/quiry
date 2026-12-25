import { db, rpc } from "./db";
import { baseUrl } from "./base-url";
import { PACK_CONSENT_VERSION } from "./credit-pricing";
import { billPay, billRequest, decryptBill, noticeVar1, packNoticeVar1, packPayEnabled, packPayAll, packPayList, payappEnabled } from "./payapp";

type Env = Record<string, string | undefined>;
export type PackDeps = {
  rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>;
  pay: typeof billPay;
  register: typeof billRequest;
  env: Env;
  baseUrl: string;
};
type Ctx = { isOwner: boolean; workspaceId: string; accountId: string; wsSlug?: string };
type Err = { ok: false; error: string };
type Begin = { id: string | null; activated: boolean; amount: number; mode: "start" | "add"; packs: string[] } | null;

// 개별팩 결제 서버. Business+ 시작(business-start.ts, billing.ts)과 같은 순서다: 소유자, 플래그, 동의, 카드 -> 결제 행 먼저 -> billPay -> 결과 기록.
// 금액은 어디서도 받지 않고 DB 요금표가 계산한다. 앱이 아는 금액(expected, 합계 VAT 포함)이 DB 계산과 다르면 청구하지 않는다.
const packList = (x: unknown) => Array.isArray(x) ? [...new Set(x.map(String))].filter(Boolean) : [];
// 1단계: 동의를 기록하고, 등록한 카드가 없으면 카드 등록 결제창 주소를 돌려준다. 카드가 있으면 payurl 없이 ok 만 돌려주고 화면이 곧바로 결제를 요청한다.
export async function startPackSignup(ctx: Ctx, a: { buyerName: string; buyerPhone: string; consent: boolean; packs: string[]; expected: number }, d: Partial<PackDeps> = {}): Promise<Err | { ok: true; payurl: string | null; consentId: string }> {
  const env = d.env ?? process.env, call = d.rpc ?? rpc;
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (!packPayEnabled(env, ctx.workspaceId)) return { ok: false, error: "flag_off" };
  if (a.consent !== true) return { ok: false, error: "consent_required" };
  const packs = packList(a.packs);
  if (!packs.length || !Number.isInteger(a.expected) || a.expected <= 0) return { ok: false, error: "invalid_request" };
  const card = await call<unknown[]>("business_charge_card", { p_ws: ctx.workspaceId }).catch(() => null);
  if (card === null) return { ok: false, error: "unavailable" };
  const phone = String(a.buyerPhone ?? "").replace(/[-\s]/g, "");
  const name = String(a.buyerName ?? "").trim();
  if (!card[0] && (!name || !/^01[016789]\d{7,8}$/.test(phone))) return { ok: false, error: "invalid_buyer" };
  // 동의는 이 묶음과 금액에 한 건이고 결제 요청 한 번에 소진된다. 카드를 새로 등록하는 경우는 그 등록을 시작한 동의로만 이어서 결제한다.
  const consentId = await call<string | null>("app_pack_consent_record", { p_ws: ctx.workspaceId, p_account: ctx.accountId, p_version: PACK_CONSENT_VERSION, p_packs: packs, p_expected: a.expected, p_card_requested: !card[0] }).catch(() => null);
  if (typeof consentId !== "string" || !consentId) return { ok: false, error: "unavailable" };
  if (card[0]) return { ok: true, payurl: null, consentId };
  const r = await (d.register ?? billRequest)({ buyerName: name, buyerPhone: phone, feedbackUrl: `${d.baseUrl ?? baseUrl()}/api/payapp/notify`, returnUrl: `${d.baseUrl ?? baseUrl()}/console/${ctx.wsSlug}/settings/plan`, var1: noticeVar1(ctx.workspaceId, "card") }, env);
  return r.ok ? { ok: true, payurl: r.payurl, consentId } : { ok: false, error: r.error };
}

// 2단계(첫 시작과 더하기 공통): 등록한 카드로 billPay. 첫 시작인지 더하기인지는 DB 가 정한다.
// 결과를 모르는 응답(unknown)은 실패로 처리하지 않고 다시 청구하지 않는다. 같은 버튼 두 번은 같은 회차 행이 막아 null 이 된다(already_requested).
export async function chargePacks(ctx: Ctx, a: { packs: string[]; expected: number; consentId: string }, d: Partial<PackDeps> = {}): Promise<Err | { ok: true; status: "paid" | "activated"; amount: number }> {
  const env = d.env ?? process.env, call = d.rpc ?? rpc;
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (!packPayEnabled(env, ctx.workspaceId)) return { ok: false, error: "flag_off" };
  const packs = packList(a.packs);
  if (!packs.length || !Number.isInteger(a.expected) || a.expected < 0) return { ok: false, error: "invalid_request" };
  if (typeof a.consentId !== "string" || !/^[0-9a-f-]{36}$/i.test(a.consentId)) return { ok: false, error: "consent_required" }; // 동의 한 건의 id. 묶음, 금액, 시간, 소진은 DB 가 판정한다
  const card = (await call<{ enc_bill: string; buyer_phone: string | null }[]>("business_charge_card", { p_ws: ctx.workspaceId }))[0];
  if (!card) return { ok: false, error: "no_card" };
  const b = await call<Begin>("app_pack_charge_begin", { p_ws: ctx.workspaceId, p_packs: packs, p_expected: a.expected, p_consent: a.consentId });
  if (!b) return { ok: false, error: "not_available" }; // 금액 불일치, Free 아님, 이미 켠 팩, 같은 회차 진행 중, 동의가 없거나 소진됨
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

// 개별팩 매달 결제와 유예 만료(정기 작업, billing.ts 가 부른다). PAYAPP_ENABLED 와 (PACK_PAY_ENABLED 또는 PACK_PAY_WORKSPACES)가 모두 켜져 있을 때만 DB 도 PayApp 도 부르고, 목록만 열렸으면 목록 안 워크스페이스만 청구한다.
// 순서: app_pack_charge_due -> app_pack_renew_begin(p_expected = 요금표 합계) -> billPay -> app_pack_charge_result. 이어서 빼기 예약 적용과 유예 만료.
// 한 워크스페이스의 오류는 다른 워크스페이스를 막지 않고, DB 함수가 없는 운영에서는 이 함수 안에서만 실패한다. 결과를 모르는 응답(unknown)은 다시 청구하지 않는다.
export type PackRenewResult = { due: number; paid: number; failed: number; unknown: number; skipped: number; mismatch: number; expired: number };
export type PackPrices = (ws: string) => Promise<Record<string, number>>; // 지금 쓰는 팩(빼기 예약한 팩 제외)의 월 공급가
const defaultPrices: PackPrices = async (ws) => {
  const [a, k] = await Promise.all([db().from("workspace_app_packs").select("pack, remove_at").eq("workspace_id", ws), db().from("app_packs").select("code, price_won")]);
  if (a.error || k.error) throw new Error("price_read");
  const price = new Map((k.data ?? []).map((x: { code: string; price_won: number }) => [x.code, x.price_won] as const));
  const now = Date.now(), out: Record<string, number> = {};
  for (const x of (a.data ?? []) as { pack: string; remove_at: string | null }[]) if ((!x.remove_at || Date.parse(x.remove_at) > now) && price.has(x.pack)) out[x.pack] = price.get(x.pack)!;
  return out;
};
export async function runPackRenewals(d: Partial<PackDeps> & { prices?: PackPrices } = {}): Promise<PackRenewResult | null> {
  const env = d.env ?? process.env, call = d.rpc ?? rpc;
  const all = packPayAll(env), only = packPayList(env);
  if (!payappEnabled(env) || (!all && !only.length)) return null; // 전체도 목록도 닫혀 있으면 DB 도 PayApp 도 부르지 않는다
  const r: PackRenewResult = { due: 0, paid: 0, failed: 0, unknown: 0, skipped: 0, mismatch: 0, expired: 0 };
  let due: { workspace_id: string; cycle: string }[] = [];
  try { due = await call<typeof due>("app_pack_charge_due", {}); } catch (e) { console.error("[pack-renew] due", e instanceof Error ? e.message : "error"); return r; }
  due = due.filter((x) => all || only.includes(x.workspace_id.toLowerCase())); // 목록 밖은 청구하지 않는다(charge_due 는 행을 잠그거나 청구 중으로 바꾸지 않는다)
  r.due = due.length;
  for (const x of due) {
    try {
      const sum = Object.values(await (d.prices ?? defaultPrices)(x.workspace_id)).reduce((s, v) => s + v, 0);
      const card = (await call<{ enc_bill: string; buyer_phone: string | null }[]>("business_charge_card", { p_ws: x.workspace_id }))[0];
      if (!card || sum <= 0) { r.skipped++; continue; } // 카드 없는 결제일은 charge_due 가 유예를 시작하고 여기까지 오지 않는다
      const b = await call<{ id: string; amount: number; packs: string[] } | null>("app_pack_renew_begin", { p_ws: x.workspace_id, p_cycle: x.cycle, p_expected: sum + Math.round(sum * 0.1) });
      if (!b) { r.mismatch++; console.error("[pack-renew] 청구하지 않음(금액 불일치 또는 진행 중)", x.workspace_id, x.cycle, sum + Math.round(sum * 0.1)); continue; }
      let outcome: "paid" | "failed" | "unknown" = "failed", mul = "", err = "";
      try {
        const p = await (d.pay ?? billPay)({ encBill: decryptBill(card.enc_bill, env), goodname: `quiry 개별팩 ${b.packs.join(", ")}`, price: b.amount, phone: card.buyer_phone ?? "", feedbackUrl: `${d.baseUrl ?? env.PUBLIC_BASE_URL ?? ""}/api/payapp/notify`, var1: packNoticeVar1(x.workspace_id, b.id) }, env);
        if (p.ok) { outcome = "paid"; mul = p.mul_no; } else { outcome = p.unknown ? "unknown" : "failed"; err = p.error; }
      } catch (e) { err = e instanceof Error ? e.message : "error"; } // 복호화 실패 등은 billPay 전이라 청구되지 않았다
      if (outcome === "unknown") console.error("[pack-renew] 결과 모름, 확인 필요", x.workspace_id, b.id);
      await call("app_pack_charge_result", { p_pay: b.id, p_outcome: outcome, p_mul_no: mul || null, p_error: err || null }).catch((e) => console.error("[pack-renew] 결과 기록 실패", b.id, e instanceof Error ? e.message : "error"));
      r[outcome]++;
    } catch (e) { console.error("[pack-renew]", x.workspace_id, e instanceof Error ? e.message : "error"); }
  }
  r.expired = await call<number>("app_pack_remove_expire", {}).then(() => call<number>("app_pack_billing_expire", {})).catch((e) => { console.error("[pack-renew] expire", e instanceof Error ? e.message : "error"); return 0; });
  return r;
}
