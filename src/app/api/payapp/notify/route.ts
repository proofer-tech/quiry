import { rpc } from "@/lib/db";
import { verifyNotice } from "@/lib/payapp";

export const dynamic = "force-dynamic";

// PayApp 통보(feedbackurl). 원문을 먼저 저장한 뒤 처리한다. 처리가 실패해도 원문은 남고, 성공이든 이미 받은 통보든 SUCCESS 를 돌려줘야 PayApp 이 다시 보내지 않는다.
export async function POST(req: Request) {
  const p = Object.fromEntries(new URLSearchParams(await req.text()));
  const verified = verifyNotice(p);
  const id = await rpc<number>("payapp_receive", { p_raw: p, p_verified: verified });
  if (!verified) return new Response("unauthorized", { status: 401 });
  try { await rpc("payapp_process", { p_notice: id }); } catch (e) { console.error("[payapp]", id, e); return new Response("retry", { status: 500 }); }
  return new Response("SUCCESS");
}
