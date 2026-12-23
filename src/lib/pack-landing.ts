// form, link 랜딩(정적 HTML 문자열)의 개별팩 가운데 카드가 쓰는 값. 가격과 크레딧은 plan-table 의 개별팩 표에서 읽는다.
// 워드마크 SVG 는 src/components/PackName.tsx 와 같은 글자 경로다(시안 .svc-wm).
import { getPlanTable } from "./plan-table";

const WM: Record<"form" | "link", string> = {
  form: `<svg class="svc-wm" viewBox="-16 40 470 240" role="img" aria-label="form"><path d="M70,84 C62,60 26,58 26,96 V260 M0,152 H58 C80,152 92,158 100,170 M158,142 A58,58 0 1 0 158.1,142 M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260" fill="none" stroke="#0E7581" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  link: `<svg class="svc-wm" viewBox="10 40 422 240" role="img" aria-label="link"><path d="M26,60 V230 C26,256 44,262 60,254 M110,142 V260 M170,260 V142 M170,196 C170,160 192,142 220,142 C248,142 270,160 270,196 V260 M330,60 V260 M410,142 L334,214 M360,190 L416,260" fill="none" stroke="#0A7BC4" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"/><circle cx="110" cy="92" r="19" fill="#0A7BC4"/></svg>`,
};
export const packWm = (app: "form" | "link") => WM[app];
export const packWon = (app: "form" | "link") => getPlanTable().appPacks[app].price_won.toLocaleString("ko-KR");
export const packManCredit = (app: "form" | "link") => Math.round(getPlanTable().appPacks[app].monthly_credits / 10000);
