import { timingSafeEqual } from "node:crypto";

// PayApp 결제. 키(PAYAPP_USERID, PAYAPP_LINKKEY, PAYAPP_LINKVAL)와 PAYAPP_ENABLED=1 이 모두 있을 때만 결제 요청이 나간다.
export const payappEnabled = (env: Record<string, string | undefined> = process.env) =>
  env.PAYAPP_ENABLED === "1" && !!env.PAYAPP_USERID && !!env.PAYAPP_LINKKEY && !!env.PAYAPP_LINKVAL;

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

// 통보 검증: 통보에 실린 linkkey, linkval 이 우리 값과 같아야 한다. 키가 설정돼 있지 않으면 어떤 통보도 통과시키지 않는다.
export function verifyNotice(p: Record<string, string>, env: Record<string, string | undefined> = process.env): boolean {
  if (!env.PAYAPP_LINKKEY || !env.PAYAPP_LINKVAL) return false;
  return same(p.linkkey ?? "", env.PAYAPP_LINKKEY) && same(p.linkval ?? "", env.PAYAPP_LINKVAL);
}

export const noticeVar1 = (ws: string, kind: "pack" | "business") => `${ws}:${kind}`;

// 결제 요청. 플래그가 꺼져 있으면 요청하지 않고 flag_off 를 돌려준다.
export async function requestPayment(a: { ws: string; kind: "pack" | "business"; goodname: string; price: number; phone: string; feedbackUrl: string }, env: Record<string, string | undefined> = process.env): Promise<{ ok: false; error: string } | { ok: true; payurl: string; mul_no: string }> {
  if (!payappEnabled(env)) return { ok: false, error: "flag_off" };
  const body = new URLSearchParams({ cmd: "payrequest", userid: env.PAYAPP_USERID!, goodname: a.goodname, price: String(a.price), recvphone: a.phone, var1: noticeVar1(a.ws, a.kind), feedbackurl: a.feedbackUrl, smsuse: "n" });
  const r = await fetch("https://api.payapp.kr/oapi/apiLoad.html", { method: "POST", body });
  const q = new URLSearchParams(await r.text());
  if (q.get("state") !== "1") return { ok: false, error: q.get("errorMessage") ?? "payapp_error" };
  return { ok: true, payurl: q.get("payurl") ?? "", mul_no: q.get("mul_no") ?? "" };
}
