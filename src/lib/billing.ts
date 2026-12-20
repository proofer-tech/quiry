import { rpc } from "@/lib/db";
import { payappEnabled, requestPayment } from "@/lib/payapp";

type Due = { workspace_id: string; pack_code: string; won: number; credits: number };
export type BillingDeps = {
  rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>;
  pay: typeof requestPayment;
  env: Record<string, string | undefined>;
  baseUrl: string;
};

// 결제 정기 작업. PAYAPP_ENABLED 가 꺼져 있으면 DB 도 PayApp 도 부르지 않고 바로 돌아온다.
// 켜져 있으면: (1) 유예가 끝난 Business 를 free 로 내리고 (2) 자동 충전 대상에게 고른 묶음을 결제 요청한다(월 3회 상한과 급증 멈춤은 DB 함수가 판정).
// ponytail: PayApp 카드 등록(빌링) 결제 범위는 연동 때 확인한다. 지금은 일반 결제 요청(payurl)을 만들어 요청 행만 남기고 phone 은 빈 값이다. 업그레이드: 빌링키 결제 호출로 교체.
export async function runBilling(d: Partial<BillingDeps> = {}) {
  const env = d.env ?? process.env;
  if (!payappEnabled(env)) return { skipped: true as const };
  const call = d.rpc ?? rpc;
  const pay = d.pay ?? requestPayment;
  const downgraded = await call<number>("credit_billing_expire", {});
  const due = await call<Due[]>("credit_auto_charge_due", {});
  let charged = 0;
  for (const x of due) {
    const r = await pay({ ws: x.workspace_id, kind: "pack", goodname: `quiry 크레딧 ${x.credits.toLocaleString("ko-KR")}`, price: x.won, phone: "", feedbackUrl: `${d.baseUrl ?? env.PUBLIC_BASE_URL ?? ""}/api/payapp/notify` }, env);
    if (!r.ok) { console.error("[billing] auto charge", x.workspace_id, r.error); continue; }
    await call("credit_auto_charge_record", { p_ws: x.workspace_id, p_pack: x.pack_code, p_mul_no: r.mul_no });
    charged++;
  }
  return { skipped: false as const, downgraded, due: due.length, charged };
}
