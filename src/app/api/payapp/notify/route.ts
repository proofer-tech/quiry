import { rpc } from "@/lib/db";
import { sanitizeNotice, verifyNotice } from "@/lib/payapp";
import { runCardDeletions } from "@/lib/payapp-card";
import { alertPaymentFailed } from "@/lib/notify/operator";

export const dynamic = "force-dynamic";

// PayApp 통보(feedbackurl). 원문을 먼저 저장한 뒤 처리한다. 처리가 실패해도 원문은 남고, 성공이든 이미 받은 통보든 SUCCESS 를 돌려줘야 PayApp 이 다시 보내지 않는다.
// 카드 등록 통보(encBill 이 있음)는 암호문으로 바꾼 채 저장하고 payapp_card_process 가 처리한다. linkkey, linkval, hash 원값은 저장하지 않는다.
export async function POST(req: Request) {
  const p = Object.fromEntries(new URLSearchParams(await req.text()));
  const verified = verifyNotice(p);
  const raw = sanitizeNotice(p);
  const card = !!p.encBill;
  const id = await rpc<number>("payapp_receive", { p_raw: raw, p_verified: verified });
  if (!verified) return new Response("unauthorized", { status: 401 });
  try {
    // failed 는 결제는 됐는데 지급이나 처리가 안 된 경우다. 운영자에게 알리고 500 을 돌려 PayApp 이 같은 통보를 다시 보내게 한다(재전송은 새 통보 행으로 처리되고 같은 mul_no 는 한 번만 지급된다).
    const res = await rpc<string>(card ? "payapp_card_process" : "payapp_process", { p_notice: id });
    if (res === "failed") {
      if (!card) await alertPaymentFailed(id).catch((e) => console.error("[payapp] alert", id, e instanceof Error ? e.message : "error"));
      return new Response("retry", { status: 500 });
    }
    // 새 카드 저장이 커밋된 뒤 이전 카드를 지운다. 삭제가 실패해도 통보는 성공으로 답한다(대기 행이 남아 정기 작업이 다시 시도한다).
    if (card && res === "processed") await runCardDeletions(String(p.var1 ?? "").split(":")[0]).catch((e) => console.error("[payapp] 이전 카드 삭제", id, e instanceof Error ? e.message : "error"));
  } catch (e) { console.error("[payapp]", id, e instanceof Error ? e.message : "error"); return new Response("retry", { status: 500 }); }
  return new Response("SUCCESS");
}
