import type { AppPack } from "./plan-table";

// 개별팩 담기 드로어의 금액 계산. 결제 금액은 DB(app_pack_charge_begin)가 다시 계산하고 앱이 아는 금액과 다르면 청구하지 않으므로,
// 여기는 화면에 보이는 값과 p_expected 를 만드는 쪽이다. 날짜는 모두 한국 시각 기준 YYYY-MM-DD 문자열이다.
const D = (s: string) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const S = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const days = (a: string, b: string) => Math.round((D(b) - D(a)) / 86400000);
const monthDays = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

// 다음 결제일 r 의 앞 달에서 결제일 a(없는 달은 말일). SQL app_pack_cycle_start 와 같다.
export function cycleStart(r: string, a: number): string {
  const [y, m] = r.split("-").map(Number);
  const py = m === 1 ? y - 1 : y, pm0 = m === 1 ? 11 : m - 2;
  return S(Date.UTC(py, pm0, Math.min(a, monthDays(py, pm0))));
}

// 오늘 + 한 달(없는 날은 말일). 첫 결제한 날이 결제일이다.
export function plusMonth(today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y, nm0 = m === 12 ? 0 : m;
  return S(Date.UTC(ny, nm0, Math.min(d, monthDays(ny, nm0))));
}

export type Cart = {
  adding: boolean; // 쓰는 개별팩이 있어 중간에 더하는 중
  split: boolean; // 오늘 결제할 금액(expected)과 매달 결제액이 다르다. 더하기, 그리고 결제일 없이 켜진 팩이 있는 첫 시작(DB 는 담은 팩만 청구한다)
  sum: number; credits: number; vat: number; total: number; // 쓰는 팩 + 담은 팩, 월 공급가-크레딧-VAT-매달 결제액
  supplyToday: number; todayAmount: number; leftDays: number; // 오늘 결제할 금액(VAT 포함)과 남은 날수
  next: string; // 다음 결제일(첫 시작은 오늘 + 한 달, 더하기는 지금 결제일)
  lastDay: string; // 더하기 결제가 덮는 마지막 날(다음 결제일 전날)
  expected: number; // chargePacksAction 의 expected: 오늘 결제할 금액(VAT 포함)
  gap: number; // Business+ 월 공급가까지 남은 금액(음수면 넘음)
};
export function cartOf(packs: AppPack[], using: string[], picks: string[], today: string, renew: string | null, anchor: number | null, bizPrice: number): Cart {
  const sumOf = (l: string[]) => packs.filter((p) => l.includes(p.code)).reduce((a, p) => a + p.price_won, 0);
  const sum = sumOf(using) + sumOf(picks), pick = sumOf(picks);
  const credits = packs.filter((p) => using.includes(p.code) || picks.includes(p.code)).reduce((a, p) => a + p.monthly_credits, 0);
  const vat = Math.round(sum * 0.1);
  const adding = !!renew && using.length > 0;
  let supplyToday = pick, leftDays = 0, next = plusMonth(today);
  if (adding && renew) {
    const cyc = days(cycleStart(renew, anchor ?? Number(renew.slice(8))), renew);
    leftDays = Math.max(0, Math.min(days(today, renew), cyc));
    supplyToday = cyc > 0 ? Math.round((pick * leftDays) / cyc) : 0;
    next = renew;
  }
  const todayAmount = supplyToday + Math.round(supplyToday * 0.1);
  return { adding, split: todayAmount !== sum + vat, sum, credits, vat, total: sum + vat, supplyToday, todayAmount, leftDays, next, lastDay: S(D(next) - 86400000), expected: todayAmount, gap: bizPrice - sum };
}

// 결제 진행 안내의 다음 상태. paid 는 결제를 요청한 팩(진행 중이 아니면 null)이고, 그 팩이 모두 켜지면(on) 안내를 끝낸다(null).
// 한 번 끝나면 null 에서 다시 시작하지 않으므로, 켜진 뒤 다른 탭에서 빠져도 안내가 되살아나거나 다시 결제를 요청하지 않는다.
export function payingNext(paid: string[] | null, on: string[]): string[] | null {
  return paid && paid.length > 0 && paid.every((p) => on.includes(p)) ? null : paid;
}

// 문의하기가 위젯에 넘기는 문장. total 은 드로어에 보이는 매달 결제액(VAT 포함)이고, 담은 팩도 쓰는 팩도 없으면 빈 문자열이다(문의 버튼이 보이지 않는 경우).
export function askMessage(T: (k: string, v?: Record<string, string | number>) => string, using: string[], picks: string[], total: string): string {
  const name = (l: string[]) => l.map((c) => T(`settings.plan.single.${c}.app`)).join(", ");
  if (picks.length) return using.length ? T("settings.plan.cart.askMsgAdd", { using: name(using), names: name(picks), total }) : T("settings.plan.cart.askMsg", { names: name(picks), total });
  return using.length ? T("settings.plan.cart.askMsgUsing", { using: name(using), total }) : "";
}
