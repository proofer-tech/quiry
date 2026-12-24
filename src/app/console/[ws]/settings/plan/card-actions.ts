"use server";
import { settingsCtx } from "@/lib/settings";
import { requestCardRegistration } from "@/lib/payapp-card";
import { requestManualCharge } from "@/lib/payapp-charge";

// 카드 등록 결제창 주소. 소유자만 부를 수 있고 워크스페이스는 로그인 확인에서 정해진 것만 쓴다.
export async function startCardRegistration(ws: string, buyerName: string, buyerPhone: string) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return requestCardRegistration({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id }, { buyerName, buyerPhone });
}

// 크레딧 수동 충전: 등록한 카드로 묶음을 결제한다. 소유자만 부를 수 있다. 지급은 PayApp 통보가 오면 된다.
export async function chargeCredits(ws: string, pack: string) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return requestManualCharge({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id, accountId: ctx.account.id }, pack);
}
