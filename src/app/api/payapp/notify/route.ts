import { rpc } from "@/lib/db";
import { verifyNotice } from "@/lib/payapp";
import { alertPaymentFailed } from "@/lib/notify/operator";

export const dynamic = "force-dynamic";

// PayApp 통보(feedbackurl). 원문을 먼저 저장한 뒤 처리한다. 처리가 실패해도 원문은 남고, 성공이든 이미 받은 통보든 SUCCESS 를 돌려줘야 PayApp 이 다시 보내지 않는다.
export async function POST(req: Request) {
  const p = Object.fromEntries(new URLSearchParams(await req.text()));
  const verified = verifyNotice(p);
  const id = await rpc<number>("payapp_receive", { p_raw: p, p_verified: verified });
  if (!verified) return new Response("unauthorized", { status: 401 });
  try {
    // failed 는 결제는 됐는데 지급이나 처리가 안 된 경우다. 운영자에게 알리고 500 을 돌려 PayApp 이 같은 통보를 다시 보내게 한다(재전송은 새 통보 행으로 처리되고 같은 mul_no 는 한 번만 지급된다).
    if (await rpc<string>("payapp_process", { p_notice: id }) === "failed") {
      await alertPaymentFailed(id).catch((e) => console.error("[payapp] alert", id, e));
      return new Response("retry", { status: 500 });
    }
  } catch (e) { console.error("[payapp]", id, e); return new Response("retry", { status: 500 }); }
  return new Response("SUCCESS");
}
