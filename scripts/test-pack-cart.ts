import { cartOf, cycleStart, plusMonth } from "../src/lib/pack-cart";
const P = [{ code: "form", app: "form", price_won: 14900, monthly_credits: 400000 }, { code: "chat", app: "chat", price_won: 19900, monthly_credits: 500000 }];
let bad = 0;
const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) { bad++; console.log("FAIL", m, a, b); } else console.log("PASS", m); };
// 시안 예: 14,900원, 31일 중 16일이면 7,690원 + VAT = 8,459원
const c = cartOf(P, ["chat"], ["form"], "2027-01-10", "2027-01-26", 26, 39000);
eq(c.leftDays, 16, "남은 날수"); eq(c.supplyToday, 7690, "더하기 공급가"); eq(c.todayAmount, 8459, "더하기 VAT 포함"); eq(c.total, 38280, "매달 결제액"); eq(c.gap, 4200, "Business+ 까지");
eq(cartOf(P, [], ["form"], "2027-01-25", null, null, 39000).total, 16390, "첫 시작 합계");
eq(cartOf(P, [], ["form"], "2027-01-31", null, null, 39000).next, "2027-02-28", "1월 31일 다음 결제일");
eq(cycleStart("2027-03-31", 31), "2027-02-28", "SQL 예 r=3-31 a=31"); eq(plusMonth("2026-12-25"), "2027-01-25", "한 달 뒤");
process.exit(bad ? 1 : 0);
