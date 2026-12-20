// 플랜별 값과 기능 판정의 앱 쪽 단일 자리. DB 의 plans, features 표와 plan_value, can_use 함수(20261222010000)와 판정이 같아야 한다.
// 동기 함수라서 서버가 loadPlanTable()(plan-load.ts)로 표를 읽어 와 setPlanTable 에 넣어 두고, 그 전에는 마이그레이션 시드와 같은 SEED 를 쓴다.
// 클라이언트 컴포넌트가 import 해도 안전하다(DB 접근 없음). SEED 는 scripts/test-plan-table.ts 가 마이그레이션 시드와 같은지 확인한다.
export type LimitKey = "monthly_credits" | "contact_limit" | "workspace_limit" | "form_limit" | "webhook_limit" | "attach_gb" | "send_domain_limit";
export type PlanRow = { code: string; rank: number } & Record<LimitKey, number | null>;
export type PlanTable = { plans: Record<string, PlanRow>; features: Record<string, string> };
export type PlanRef = string | null | undefined | { plan?: string | null; plan_override?: unknown };

const P = (code: string, rank: number, monthly_credits: number | null, contact_limit: number | null, workspace_limit: number | null, form_limit: number | null, webhook_limit: number | null, attach_gb: number | null, send_domain_limit: number | null): PlanRow =>
  ({ code, rank, monthly_credits, contact_limit, workspace_limit, form_limit, webhook_limit, attach_gb, send_domain_limit });

export const SEED: PlanTable = {
  plans: {
    free: P("free", 0, 100000, 1000, 1, 1, 1, 1, 1),
    business: P("business", 10, 1000000, 100000, null, null, null, 100, null),
    partner: P("partner", 20, null, null, null, null, null, null, null),
  },
  features: {
    hide_brand: "business", link_no_interstitial: "business", consent_notice_mail: "business", sms: "business", lms: "business", alimtalk: "business", bulk_export: "business",
    send_senders: "partner", form_embed: "partner", send_unlimited: "partner",
  },
};

let cur: PlanTable = SEED;
export const setPlanTable = (t: PlanTable) => { cur = t; };
export const getPlanTable = () => cur;

const ref = (r: PlanRef): { plan: string | null; ov: Record<string, unknown> | null } => {
  const plan = typeof r === "string" ? r : r?.plan ?? null;
  const o = r && typeof r === "object" ? r.plan_override : null;
  return { plan, ov: o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null };
};

// can_use: plan_override.features[key] 가 true/false 면 그 값, 아니면 플랜 rank >= 기능 min_plan 의 rank. 모르는 기능이나 플랜은 false.
export function hasFeature(r: PlanRef, key: string): boolean {
  const { plan, ov } = ref(r);
  const f = (ov?.features as Record<string, unknown> | undefined)?.[key];
  if (typeof f === "boolean") return f;
  const min = cur.features[key] && cur.plans[cur.features[key]], mine = plan ? cur.plans[plan] : undefined;
  return !!min && !!mine && mine.rank >= min.rank;
}

// plan_value: plan_override 에 같은 키가 있으면 그 값(null 은 무제한), 없으면 plans 표 값. null 은 무제한. 플랜을 모르면 null.
export function planLimit(r: PlanRef, key: LimitKey): number | null {
  const { plan, ov } = ref(r);
  if (ov && key in ov) return ov[key] === null ? null : Number(ov[key]);
  return (plan ? cur.plans[plan]?.[key] : null) ?? null;
}

// 한도가 있는 플랜의 code 들(예: workspace_limit 가 있는 Free). 쿼리의 .in("plan", ...) 용이다.
export const plansWithLimit = (key: LimitKey): string[] => Object.values(cur.plans).filter((p) => p[key] !== null).map((p) => p.code);
// 기능을 못 쓰는 플랜들(예: Business 기능이 없는 Free, Business). .in("plan", ...) 용이다.
export const plansWithFeature = (key: string): string[] => Object.values(cur.plans).filter((p) => hasFeature(p.code, key)).map((p) => p.code);
