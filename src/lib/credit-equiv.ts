// 충전 묶음과 플랜 카드의 "쓸 수 있는 양" 환산. 크레딧 단가(credits-data.ts RATE_TABLE)와 같은 값이어야 하고 scripts/test-credit-equiv.ts 가 맞는지 확인한다.
// credits-data 는 server-only 라 클라이언트(ChargePanel)가 못 읽어서 단가를 여기 한 번 더 둔다.
// 순서는 시안 그대로: 새 문의, 발송 메일, 설문 응답, 동의 기록, 링크 클릭.
export const EQUIV = [
  { meter: "conversation", pack: "chat", rate: 90 },
  { meter: "send_mail", pack: "send", rate: 10 },
  { meter: "form_response", pack: "form", rate: 30 },
  { meter: "consent", pack: "term", rate: 1 },
  { meter: "link_click", pack: "link", rate: 1 },
] as const;
export type EquivMeter = (typeof EQUIV)[number]["meter"];

// 앞 두 자리만 남기고 내린다(1,111 -> 1,100, 16,666 -> 16,000). 시안의 어림 표기와 같다.
const floor2 = (n: number) => { const p = 10 ** Math.max(0, String(Math.floor(n)).length - 2); return Math.floor(n / p) * p; };
// ko 는 만 단위로 읽는다(11,000 -> 1만 1천, 100,000 -> 10만). 1만 미만은 쉼표.
export function equivNum(n: number, locale: "ko" | "en"): string {
  const v = floor2(n);
  if (locale === "en" || v < 10000) return v.toLocaleString(locale === "en" ? "en-US" : "ko-KR");
  const man = Math.floor(v / 10000), cheon = Math.floor((v % 10000) / 1000);
  return `${man.toLocaleString("ko-KR")}만${cheon ? ` ${cheon}천` : ""}`;
}
// 앱 묶음 코드(chat, send, ...)로 고른 줄. apps 가 없으면 다섯 가지 모두.
export const equivRows = (credits: number, apps?: readonly string[]) =>
  EQUIV.filter((e) => !apps || apps.includes(e.pack)).map((e) => ({ meter: e.meter, n: Math.floor(credits / e.rate) }));
