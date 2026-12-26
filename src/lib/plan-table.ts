// 플랜별 값과 기능 판정의 앱 쪽 단일 자리. DB 의 plans, features 표와 plan_value, can_use 함수(20261222010000)와 판정이 같아야 한다.
// 동기 함수라서 서버가 loadPlanTable()(plan-load.ts)로 표를 읽어 와 setPlanTable 에 넣어 두고, 그 전에는 마이그레이션 시드와 같은 SEED 를 쓴다.
// 클라이언트 컴포넌트가 import 해도 안전하다(DB 접근 없음). SEED 는 scripts/test-plan-table.ts 가 마이그레이션 시드와 같은지 확인한다.
export type LimitKey = "monthly_credits" | "contact_limit" | "workspace_limit" | "form_limit" | "webhook_limit" | "attach_gb" | "send_domain_limit";
export type PlanRow = { code: string; rank: number } & Record<LimitKey, number | null>;
export type AppPack = { code: string; app: string; price_won: number; monthly_credits: number };
// features: 기능 키 -> 최소 플랜 code. featureApp: 기능 키 -> 그 기능을 여는 개별팩 code(없으면 Business+ 만).
export type PlanTable = { plans: Record<string, PlanRow>; features: Record<string, string>; featureApp: Record<string, string>; appPacks: Record<string, AppPack> };
// app_packs: 워크스페이스가 켠 개별팩 code 목록(workspace_app_packs).
export type PlanRef = string | null | undefined | { plan?: string | null; plan_override?: unknown; app_packs?: string[] | null; workspace_app_packs?: { pack: string }[] | null };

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
    hide_brand_chat: "business", hide_brand_send: "business", hide_brand_form: "business", hide_brand_term: "business", chat_reply_sms: "business",
    send_senders: "business", form_embed: "business", send_unlimited: "partner",
  },
  featureApp: {
    link_no_interstitial: "link", consent_notice_mail: "term", sms: "send", lms: "send", alimtalk: "send",
    hide_brand_chat: "chat", hide_brand_send: "send", hide_brand_form: "form", hide_brand_term: "term", chat_reply_sms: "chat",
  },
  // 개별팩 가격(VAT 별도)과 매달 크레딧은 이 표 한 곳과 마이그레이션 app_packs 시드에서만 바꾼다.
  appPacks: {
    chat: { code: "chat", app: "chat", price_won: 19900, monthly_credits: 500000 },
    send: { code: "send", app: "send", price_won: 19900, monthly_credits: 500000 },
    form: { code: "form", app: "form", price_won: 14900, monthly_credits: 400000 },
    term: { code: "term", app: "term", price_won: 9900, monthly_credits: 250000 },
    link: { code: "link", app: "link", price_won: 9900, monthly_credits: 250000 },
  },
};
const PACK_CONTACT_LIMIT = 100000;

let cur: PlanTable = SEED;
export const setPlanTable = (t: PlanTable) => { cur = t; };
export const getPlanTable = () => cur;

const ref = (r: PlanRef): { plan: string | null; ov: Record<string, unknown> | null; packs: string[] } => {
  const plan = typeof r === "string" ? r : r?.plan ?? null;
  const o = r && typeof r === "object" ? r.plan_override : null;
  const packs = r && typeof r === "object" ? [...(Array.isArray(r.app_packs) ? r.app_packs : []), ...(Array.isArray(r.workspace_app_packs) ? r.workspace_app_packs.map((x) => x.pack) : [])] : [];
  return { packs, plan, ov: o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null };
};

// can_use: plan_override.features[key] 가 true/false 면 그 값, 아니면 플랜 rank >= 기능 min_plan 의 rank. 모르는 기능이나 플랜은 false.
export function hasFeature(r: PlanRef, key: string): boolean {
  const { plan, ov, packs } = ref(r);
  const f = (ov?.features as Record<string, unknown> | undefined)?.[key];
  if (typeof f === "boolean") return f;
  const min = cur.features[key] && cur.plans[cur.features[key]], mine = plan ? cur.plans[plan] : undefined;
  if (!!min && !!mine && mine.rank >= min.rank) return true;
  const app = cur.featureApp[key];
  return !!min && !!app && packs.includes(app);
}

// plan_value: plan_override 에 같은 키가 있으면 그 값(null 은 무제한), 없으면 plans 표 값. null 은 무제한. 플랜을 모르면 null.
export function planLimit(r: PlanRef, key: LimitKey): number | null {
  const { plan, ov, packs } = ref(r);
  if (ov && key in ov) return ov[key] === null ? null : Number(ov[key]);
  const v = (plan ? cur.plans[plan]?.[key] : null) ?? null;
  // free 에 개별팩이 있으면 켜진 팩 크레딧의 합(free 값은 쓰지 않는다). DB monthly_credits_total 과 같다.
  if (v !== null && key === "monthly_credits" && plan === "free" && packs.length) return packs.reduce((a, c) => a + (cur.appPacks[c]?.monthly_credits ?? 0), 0);
  // 개별팩: 하나라도 있으면 연락처 10만 이상, form 개별팩은 설문 무제한. 나머지 한도는 Business+ 만 푼다.
  if (v !== null && key === "contact_limit" && packs.length) return Math.max(v, PACK_CONTACT_LIMIT);
  if (v !== null && key === "form_limit" && packs.includes("form")) return null;
  return v;
}

// 한도가 있는 플랜의 code 들(예: workspace_limit 가 있는 Free). 쿼리의 .in("plan", ...) 용이다.
export const plansWithLimit = (key: LimitKey): string[] => Object.values(cur.plans).filter((p) => p[key] !== null).map((p) => p.code);
// 기능을 못 쓰는 플랜들(예: Business 기능이 없는 Free, Business). .in("plan", ...) 용이다.
export const plansWithFeature = (key: string): string[] => Object.values(cur.plans).filter((p) => hasFeature(p.code, key)).map((p) => p.code);

// Business+ 월 가격(VAT 별도). plans 표에는 가격 열이 없어 여기 한 곳에서 읽는다. 개별팩 합이 이 값을 넘으면 Business+ 가 더 싸다.
export const BUSINESS_PRICE_WON = 39000;
// 청구액(VAT 포함) = plans.price_won(business). DB 20261225060000 이 42900 으로 둔다.
export const BUSINESS_BILLED_WON = Math.round(BUSINESS_PRICE_WON * 1.1);
// 고른 개별팩 합(VAT 별도)이 Business+ 요금을 넘으면 Business+ 가 더 싸다는 안내를 띄운다.
export const exceedsBusiness = (sum: number) => sum > BUSINESS_PRICE_WON;
