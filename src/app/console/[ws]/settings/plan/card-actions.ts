"use server";
import { settingsCtx } from "@/lib/settings";
import { requestCardRegistration } from "@/lib/payapp-card";

// 카드 등록 결제창 주소. 소유자만 부를 수 있고 워크스페이스는 로그인 확인에서 정해진 것만 쓴다.
export async function startCardRegistration(ws: string, buyerName: string, buyerPhone: string) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return requestCardRegistration({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id }, { buyerName, buyerPhone });
}
