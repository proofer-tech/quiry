// 카드 등록 창에서 막 돌아온 한 번만 첫 결제를 부르기 위한 표시(sessionStorage) 소비. 읽으면 곧바로 지운다(성공 실패와 상관없이 한 번뿐).
export const BIZ_KEY = "quiry.biz.start"; // 카드 등록 결제창으로 나간 시각(ms)
export function takeBizResume(s: Pick<Storage, "getItem" | "removeItem">, cardReady: boolean, now = Date.now()): boolean {
  const at = Number(s.getItem(BIZ_KEY) || 0);
  if (at) s.removeItem(BIZ_KEY);
  return cardReady && at > 0 && now - at < 30 * 60_000;
}
