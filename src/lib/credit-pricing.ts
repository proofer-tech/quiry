// 요금표의 단일 출처. 서버 결제 경로, ChargePanel, 동의 문구가 모두 여기서 읽는다. DB credit_packs(won, charge_won, credits)와 같은 값이어야 한다.
// 금액은 클라이언트가 보내지 않고 묶음 코드로 이 표에서 찾는다.
export type PackCode = "pack1" | "pack2" | "pack3";
export type PackRow = { code: PackCode; credits: number; supply: number; vat: number; total: number; list: number | null; off: number };
const row = (code: PackCode, credits: number, supply: number, list: number | null, off: number): PackRow => ({ code, credits, supply, vat: Math.round(supply * 0.1), total: supply + Math.round(supply * 0.1), list, off });
export const PACKS: readonly PackRow[] = [row("pack1", 100000, 4900, null, 0), row("pack2", 500000, 22000, 24500, 10), row("pack3", 2000000, 78400, 98000, 20)];
export const packByCode = (code: unknown) => PACKS.find((p) => p.code === code);

// Business+ 월 요금(2단계). 공급가와 VAT 포함 청구액.
export const BUSINESS_PLUS = { supply: 39000, total: 42900 } as const;

// 동의 문구의 숫자와 판(버전). 문구를 바꾸면 판을 올린다. 결제 행에 이 판이 함께 남는다.
// Business+ 월 결제 동의 문구의 판. 문구를 바꾸면 올린다. business_consents 에 이 판이 남는다.
export const BUSINESS_CONSENT_VERSION = "business-monthly-2026-12-26-2";
// 개별팩 매달 결제 동의 문구의 판. business_consents 에 같은 표로 남는다.
export const PACK_CONSENT_VERSION = "app-pack-monthly-2026-12-26-2";
export const CREDIT_EXPIRY_YEARS = 1;
export const REFUND_DAYS = 7;
// 자동 충전 기준(잔액 비율 %)과 한 달 상한. DB credit_auto_charge_due 와 auto_charge_enable 이 같은 값을 쓴다.
export const AUTO_CHARGE = { pct: 10, monthly: 3 } as const;
export const AUTO_CHARGE_CONSENT_VERSION = "auto-charge-2026-12-25";
export const CONSENT_VERSION = "credit-charge-2026-12-25";

// 결제 확인 화면의 상태. 결제 행 status 와 기다린 시간으로만 정한다(잔액은 보지 않는다).
export type PayWait = "checking" | "slow" | "done" | "failed" | "cancelled";
export function payWaitState(status: string | null, elapsedMs: number, limitMs: number): PayWait {
  if (status === "paid" || status === "refunded") return "done";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "cancelled";
  return elapsedMs > limitMs ? "slow" : "checking";
}
