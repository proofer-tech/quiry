"use server";
import { db, must } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { requestCardRegistration } from "@/lib/payapp-card";
import { startBusinessPayment } from "@/lib/billing";
import { requestManualCharge } from "@/lib/payapp-charge";
import { deleteCard, scheduleCancel, undoCancel, enableAutoCharge, disableAutoCharge } from "@/lib/billing-cancel";
import { readCardSummaryFor } from "@/lib/card-summary";
import { startBusinessSignup, startBusinessWithCard } from "@/lib/business-start";
import { requestCheckout, readPaymentStatus } from "@/lib/payapp-checkout";
import { startPackSignup, chargePacks, schedulePackRemoval, undoPackRemoval } from "@/lib/pack-pay";

// 카드 등록 결제창 주소. 소유자만 부를 수 있고 워크스페이스는 로그인 확인에서 정해진 것만 쓴다.
export async function startCardRegistration(ws: string, buyerName: string, buyerPhone: string) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return requestCardRegistration({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id }, { buyerName, buyerPhone });
}

// 크레딧 수동 충전: 등록한 카드로 묶음을 결제한다. 소유자만 부를 수 있다. 지급은 PayApp 통보가 오면 된다.
export async function chargeCredits(ws: string, pack: string, consent: boolean) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return requestManualCharge({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id, accountId: ctx.account.id }, pack, consent);
}

// 해지 예약과 취소, 카드 삭제. 소유자만(함수가 한 번 더 막는다). 해지와 취소는 이벤트를 DB 함수가 같은 트랜잭션에서 남긴다.
const owner = async (ws: string) => {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return { isOwner: ctx.isOwner, workspaceId: ctx.workspace.id, accountId: ctx.account.id };
};
export async function cancelBusiness(ws: string) { return scheduleCancel(await owner(ws)); }
export async function undoCancelBusiness(ws: string) { return undoCancel(await owner(ws)); }
export async function deleteBillingCard(ws: string) { return deleteCard(await owner(ws)); }
export async function turnOnAutoCharge(ws: string, pack: string, consent: boolean) { return enableAutoCharge(await owner(ws), pack, consent); }
export async function turnOffAutoCharge(ws: string) { return disableAutoCharge(await owner(ws)); }

// 카드 등록 없이 결제창으로 크레딧 묶음 한 번 결제. 소유자만 부르고 금액은 서버가 묶음 코드로 정한다. 지급은 PayApp 통보가 한다.
export async function startCheckout(ws: string, pack: string, phone: string, consent: boolean) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return requestCheckout({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id, accountId: ctx.account.id, wsSlug: ws }, { pack, phone, consent });
}

// Business+ 시작하기 1단계: 월 결제 동의를 기록하고 카드 등록 결제창으로 보낸다. 소유자만, Free 만. plan 은 서버가 읽는다.
export async function startBusinessSignupAction(ws: string, buyerName: string, buyerPhone: string, consent: boolean) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  const plan = (must(await db().from("workspaces").select("plan").eq("id", ctx.workspace.id).single()) as { plan: string }).plan;
  return startBusinessSignup({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id, accountId: ctx.account.id, plan, wsSlug: ws }, { buyerName, buyerPhone, consent });
}

// Business+ 첫 결제: 등록한 카드로 billPay. 소유자만. 성공하면 Business 가 켜진다.
export async function startBusinessCharge(ws: string) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return startBusinessPayment({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id });
}

// Business+ 첫 결제를 등록한 카드로 바로. 소유자만, Free 만, 동의 필수. plan 은 서버가 읽는다.
export async function startBusinessWithCardAction(ws: string, consent: boolean) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  const plan = (must(await db().from("workspaces").select("plan").eq("id", ctx.workspace.id).single()) as { plan: string }).plan;
  return startBusinessWithCard({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id, accountId: ctx.account.id, plan }, { consent });
}

// 화면에 보일 카드 요약(카드사 이름, 가린 번호). 소유자만. 암호화된 빌키는 읽지 않는다.
export async function readCardSummary(ws: string) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return readCardSummaryFor(ctx.isOwner, ctx.workspace.id);
}

// 결제창이나 카드 결제 뒤 돌아온 화면이 결제 행 상태를 읽는다. 소유자와 워크스페이스는 서버가 확인한다.
export async function checkPayment(ws: string, paymentId: string) {
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  return readPaymentStatus({ isOwner: ctx.isOwner, workspaceId: ctx.workspace.id }, paymentId);
}

// 개별팩 결제(PACK_PAY_ENABLED). 모두 소유자만, 금액은 서버 요금표가 정하고 expected 는 화면이 보인 합계(VAT 포함)라서 다르면 청구하지 않는다.
const packCtx = async (ws: string) => ({ ...(await owner(ws)), wsSlug: ws });
export async function startPackSignupAction(ws: string, buyerName: string, buyerPhone: string, consent: boolean, packs: string[], expected: number) { return startPackSignup(await packCtx(ws), { buyerName, buyerPhone, consent, packs, expected }); }
export async function chargePacksAction(ws: string, packs: string[], expected: number, consentId: string) { return chargePacks(await packCtx(ws), { packs, expected, consentId }); }
export async function removePacksAction(ws: string, packs: string[]) { return schedulePackRemoval(await packCtx(ws), packs); }
export async function undoRemovePacksAction(ws: string, packs: string[]) { return undoPackRemoval(await packCtx(ws), packs); }
