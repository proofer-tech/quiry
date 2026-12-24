import { rpc } from "@/lib/db";
import { payappEnabled } from "@/lib/payapp";
import { chargeWithCard } from "@/lib/payapp-charge";

type Due = { workspace_id: string; pack_code: string; won: number; credits: number };
export type BillingDeps = {
  rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>;
  charge: typeof chargeWithCard;
  env: Record<string, string | undefined>;
  baseUrl: string;
};

// 결제 정기 작업. PAYAPP_ENABLED 가 꺼져 있으면 DB 도 PayApp 도 부르지 않고 바로 돌아온다.
// 켜져 있으면: (1) 유예가 끝난 Business 를 free 로 내리고 (2) 자동 충전 대상에게 고른 묶음을 결제 요청한다(월 3회 상한과 급증 멈춤은 DB 함수가 판정).
// 결제는 등록한 카드로 billPay 한다(payapp-charge.ts). 카드가 없거나 이전 청구가 정해지지 않았으면 결제하지 않고 사유를 DB 가 남긴다.
export async function runBilling(d: Partial<BillingDeps> = {}) {
  const env = d.env ?? process.env;
  if (!payappEnabled(env)) return { skipped: true as const };
  const call = d.rpc ?? rpc;
  const charge = d.charge ?? chargeWithCard;
  const downgraded = await call<number>("credit_billing_expire", {});
  // 해지 예약일이 지난 Business 를 free 로 내린다. 해지 예약(plan_cancel_at)이 있는 워크스페이스는 매달 결제 대상에서 빠진다(결제 쪽은 plan_cancel_at is null 만 고른다).
  // 마이그레이션 20261225030000 이 없는 운영에서는 이 호출만 실패하고 나머지 작업은 이어진다.
  const cancelled = await call<number>("business_cancel_expire", {}).catch((e) => { console.error("[billing] cancel expire", e instanceof Error ? e.message : e); return 0; });
  const due = await call<Due[]>("credit_auto_charge_due", {});
  let charged = 0;
  for (const x of due) {
    const r = await charge({ ws: x.workspace_id, pack: x.pack_code, auto: true }, { env, baseUrl: d.baseUrl });
    if (!r.ok) { console.error("[billing] auto charge", x.workspace_id, r.error); continue; }
    charged++;
  }
  return { skipped: false as const, downgraded, cancelled, due: due.length, charged };
}
