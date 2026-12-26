import { baseUrl } from "./base-url";
import { billRequest, billDelete, decryptBill, noticeVar1, payappEnabled, businessPayEnabled } from "./payapp";
import { rpc } from "./db";

// 카드 등록 요청: 워크스페이스 소유자만. 결제창(등록 페이지) 주소를 돌려준다. 등록 결과는 notify 통보로 와서 payapp_card_process 가 저장한다.
export async function requestCardRegistration(
  ctx: { isOwner: boolean; workspaceId: string },
  a: { buyerName: string; buyerPhone: string; returnUrl?: string },
  env: Record<string, string | undefined> = process.env,
  f: typeof fetch = fetch,
): Promise<{ ok: false; error: string } | { ok: true; payurl: string }> {
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (!businessPayEnabled(env, ctx.workspaceId)) return { ok: false, error: "flag_off" };
  const buyerName = a.buyerName.trim(), buyerPhone = a.buyerPhone.replace(/[^0-9]/g, "");
  if (!buyerName || buyerPhone.length < 9) return { ok: false, error: "invalid_buyer" };
  await rpc("app_pack_consent_void", { p_ws: ctx.workspaceId }).catch(() => null); // 다른 경로의 카드 등록이 시작되면 카드 등록을 기다리던 개별팩 결제 동의를 소진한다
  return billRequest({ buyerName, buyerPhone, feedbackUrl: `${baseUrl()}/api/payapp/notify`, returnUrl: a.returnUrl, var1: noticeVar1(ctx.workspaceId, "card") }, env, f);
}

// 카드를 바꾼 뒤 이전 카드를 PayApp 에서 지운다. payapp_card_process 가 이전 카드 키를 삭제 대기로 옮겨 두고, 새 카드 저장이 커밋된 뒤 여기서 billDelete 한다.
// 실패해도 새 카드는 그대로다. 대기 행이 남아 다음 통보나 결제 정기 작업(runBilling)에서 다시 시도하고, 실패는 DB 가 billing.card_delete_failed 이벤트로 남긴다(카드 키는 싣지 않는다). 최대 10번.
export async function runCardDeletions(ws: string | null = null, d: { env?: Record<string, string | undefined>; f?: typeof fetch; call?: typeof rpc } = {}): Promise<{ done: number; failed: number }> {
  const env = d.env ?? process.env, call = d.call ?? rpc, out = { done: 0, failed: 0 };
  if (!payappEnabled(env)) return out;
  const rows = await call<{ id: number; workspace_id: string; enc_bill: string }[]>("card_deletion_claim", { p_ws: ws, p_limit: 10 });
  for (const r of rows ?? []) {
    let err = "";
    try {
      const x = await billDelete({ encBill: decryptBill(r.enc_bill, env) }, env, d.f);
      if (!x.ok) err = x.error;
    } catch (e) { err = e instanceof Error ? e.message : "error"; }
    await call("card_deletion_result", { p_id: r.id, p_ok: !err, p_error: err || null });
    if (err) { out.failed++; console.error("[payapp] 이전 카드 삭제 실패", r.workspace_id, r.id, err); } else out.done++;
  }
  return out;
}

// 워크스페이스 삭제 예약이나 삭제 뒤: DB 트리거가 카드 키를 삭제 대기로 옮겨 두었으니 바로 billDelete 한다. 실패해도 삭제는 그대로 두고, 대기 행이 남아 결제 정기 작업에서 다시 시도한다.
export const deleteCardsOf = (ws: string) => runCardDeletions(ws).catch((e) => console.error("[payapp] 워크스페이스 카드 삭제", ws, e instanceof Error ? e.message : "error"));
