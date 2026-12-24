import { baseUrl } from "./base-url";
import { billRequest, noticeVar1, businessPayEnabled } from "./payapp";

// 카드 등록 요청: 워크스페이스 소유자만. 결제창(등록 페이지) 주소를 돌려준다. 등록 결과는 notify 통보로 와서 payapp_card_process 가 저장한다.
export async function requestCardRegistration(
  ctx: { isOwner: boolean; workspaceId: string },
  a: { buyerName: string; buyerPhone: string; returnUrl?: string },
  env: Record<string, string | undefined> = process.env,
  f: typeof fetch = fetch,
): Promise<{ ok: false; error: string } | { ok: true; payurl: string }> {
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (!businessPayEnabled(env)) return { ok: false, error: "flag_off" };
  const buyerName = a.buyerName.trim(), buyerPhone = a.buyerPhone.replace(/[^0-9]/g, "");
  if (!buyerName || buyerPhone.length < 9) return { ok: false, error: "invalid_buyer" };
  return billRequest({ buyerName, buyerPhone, feedbackUrl: `${baseUrl()}/api/payapp/notify`, returnUrl: a.returnUrl, var1: noticeVar1(ctx.workspaceId, "card") }, env, f);
}
