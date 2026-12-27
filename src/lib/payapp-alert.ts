// 지급 실패 알림 문구(5b3b82d0). 운영자에게는 원인 확인에 필요한 값만, 고객에게는 내부 오류 문자열 없이 고객이 아는 말로 쓴다.
// 싣지 않는 값: linkkey, linkval, hash, encBill, 구매자 전화번호(raw 에서 아래 네 값만 꺼낸다).
import { t, type Locale } from "./i18n";

export type FailedNotice = { id: number; mul_no: string | null; error: string | null; raw: Record<string, string> | null };

/** 같은 결제(mul_no)의 통보가 다시 와도 알림 한 번. mul_no 가 없으면 통보 번호 */
export const alertKey = (n: FailedNotice) => `payapp:${n.mul_no || n.id}`;

export function operatorAlert(n: FailedNotice, wsName: string | null) {
  const no = n.mul_no || `통보 ${n.id}`;
  const price = n.raw?.price ? `${Number(n.raw.price).toLocaleString("ko-KR")}원` : "금액 모름";
  return {
    title: `결제는 됐지만 지급에 실패했어요 (${no})`,
    lines: [`결제번호 ${no}`, `고객 워크스페이스 ${wsName ?? "찾지 못함(var1 확인)"}`, `금액 ${price}`, `내부 오류 ${n.error ?? "없음"}`],
  };
}

export function customerAlert(L: Locale = "ko") {
  return {
    title: t(L, "mail.grantFailed.title"),
    lines: [t(L, "mail.grantFailed.done"), t(L, "mail.grantFailed.contact")],
  };
}
