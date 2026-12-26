import { t } from "../src/lib/i18n";
import { askMessage, cartOf, cycleStart, payingNext, plusMonth } from "../src/lib/pack-cart";
const P = [{ code: "form", app: "form", price_won: 14900, monthly_credits: 400000 }, { code: "chat", app: "chat", price_won: 19900, monthly_credits: 500000 }];
let bad = 0;
const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) { bad++; console.log("FAIL", m, a, b); } else console.log("PASS", m); };
// 시안 예: 14,900원, 31일 중 16일이면 7,690원 + VAT = 8,459원
const c = cartOf(P, ["chat"], ["form"], "2027-01-10", "2027-01-26", 26, 39000);
eq(c.leftDays, 16, "남은 날수"); eq(c.supplyToday, 7690, "더하기 공급가"); eq(c.todayAmount, 8459, "더하기 VAT 포함"); eq(c.total, 38280, "매달 결제액"); eq(c.gap, 4200, "Business+ 까지");
eq(cartOf(P, [], ["form"], "2027-01-25", null, null, 39000).total, 16390, "첫 시작 합계");
eq(cartOf(P, [], ["form"], "2027-01-31", null, null, 39000).next, "2027-02-28", "1월 31일 다음 결제일");
eq(cycleStart("2027-03-31", 31), "2027-02-28", "SQL 예 r=3-31 a=31"); eq(plusMonth("2026-12-25"), "2027-01-25", "한 달 뒤");
// 화면의 오늘 금액(todayAmount)은 언제나 expected 와 같고, 매달 결제액과 다를 때만 split 이다.
const L = [...P, { code: "link", app: "link", price_won: 9900, monthly_credits: 200000 }, { code: "term", app: "term", price_won: 9900, monthly_credits: 200000 }];
const m = cartOf(L, ["link"], ["term"], "2027-01-10", null, null, 39000); // 결제일 없이 켜진 팩 + 담은 팩: DB 는 term 만 청구
eq(m.adding, false, "켜진 팩 있음 + renew null: 첫 시작"); eq(m.todayAmount, m.expected, "켜진 팩 있음: 오늘 = expected"); eq(m.expected, 10890, "켜진 팩 있음: 담은 팩만 10,890원");
eq(m.total, 21780, "켜진 팩 있음: 매달 21,780원"); eq(m.split, true, "켜진 팩 있음: 매달 줄 따로");
const f = cartOf(L, [], ["term"], "2027-01-10", null, null, 39000);
eq(f.todayAmount, f.expected, "첫 시작: 오늘 = expected"); eq(f.expected, 10890, "첫 시작 10,890원"); eq(f.split, false, "첫 시작: 오늘 = 매달");
eq(c.todayAmount, c.expected, "더하기: 오늘 = expected"); eq(c.split, true, "더하기: 매달 줄 따로");
// 결제 완료 후 전환: 진행 중(paid) -> 일부만 켜짐이면 유지 -> 모두 켜지면 끝(null) -> 다른 탭에서 빠져도 null 에서 되살아나지 않는다
let paid: string[] | null = ["term", "form"];
paid = payingNext(paid, ["link"]); eq(paid?.join("+"), "term+form", "켜지기 전: 진행 안내 유지");
paid = payingNext(paid, ["link", "term"]); eq(paid?.join("+"), "term+form", "일부만 켜짐: 유지");
paid = payingNext(paid, ["link", "term", "form"]); eq(paid, null, "모두 켜짐: 안내 끝");
paid = payingNext(paid, ["link"]); eq(paid, null, "켜진 뒤 빠져도 되살아나지 않음");
eq(payingNext([], ["link"])?.length, 0, "빈 목록은 끝내지 않음");
const ko = (k: string, v?: Record<string, string | number>) => t("ko", k, v), en = (k: string, v?: Record<string, string | number>) => t("en", k, v);
eq(ko("settings.plan.cart.paying").endsWith("."), true, "cart.paying 마침표 ko"); eq(en("settings.plan.cart.paying").endsWith("."), true, "cart.paying 마침표 en");
eq(ko("settings.plan.biz.paying").endsWith("."), true, "biz.paying 마침표 ko"); eq(en("settings.plan.biz.paying").endsWith("."), true, "biz.paying 마침표 en");
eq(askMessage(ko, [], ["form", "chat"], "34,800원"), "개별팩을 켜고 싶어요. 담은 팩: 설문, 문의. 매달 34,800원이고 VAT 포함이에요.", "담은 팩 ko");
eq(askMessage(ko, ["chat"], ["form"], "38,280원").includes("쓰는 팩: 문의. 더할 팩: 설문."), true, "쓰는 팩에 더하기 ko");
eq(askMessage(ko, ["chat"], [], "21,890원").includes("쓰는 팩: 문의."), true, "쓰는 팩만 ko");
eq(askMessage(ko, [], [], "0원"), "", "아무것도 없으면 빈 문장");
console.log(askMessage(en, [], ["form"], "KRW 16,390"));
process.exit(bad ? 1 : 0);
