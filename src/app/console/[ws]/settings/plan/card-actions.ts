"use server";
import { settingsCtx } from "@/lib/settings";
import { requestCardRegistration } from "@/lib/payapp-card";
import { requestManualCharge } from "@/lib/payapp-charge";
import { deleteCard, scheduleCancel, undoCancel } from "@/lib/billing-cancel";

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

// 해지 예약과 취소, 카드 삭제. 소유자만(함수가 한 번 더 막는다). 해지와 취소는 이벤트를 DB 함수가 같은 트랜잭션에서 남긴다.
const owner = async (ws: string) => {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return { isOwner: ctx.isOwner, workspaceId: ctx.workspace.id, accountId: ctx.account.id };
};
export async function cancelBusiness(ws: string) { return scheduleCancel(await owner(ws)); }
export async function undoCancelBusiness(ws: string) { return undoCancel(await owner(ws)); }
export async function deleteBillingCard(ws: string) { return deleteCard(await owner(ws)); }
