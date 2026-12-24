import { rpc } from "./db";
import { baseUrl } from "./base-url";
import { BUSINESS_CONSENT_VERSION } from "./credit-pricing";
import { businessPayEnabled } from "./payapp";
import { requestCardRegistration } from "./payapp-card";

type Env = Record<string, string | undefined>;
export type StartDeps = { rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>; register: typeof requestCardRegistration; env: Env; baseUrl: string };

// Free 의 "Business+ 시작하기" 1단계: 월 결제 동의를 기록하고 카드 등록 결제창 주소를 돌려준다. 소유자만.
// 순서: 소유자, 플래그, 이미 Business 인지(plan 은 서버가 읽어 넘긴다), 동의, 이름과 번호 -> 동의 기록 -> 카드 등록 요청.
// 첫 결제는 카드 등록 통보가 온 뒤 화면이 startBusinessPayment(billing.ts)를 부른다. 금액은 어디서도 받지 않고 요금표가 정한다.
export async function startBusinessSignup(
  ctx: { isOwner: boolean; workspaceId: string; accountId: string; plan: string; wsSlug: string },
  a: { buyerName: string; buyerPhone: string; consent: boolean },
  d: Partial<StartDeps> = {},
): Promise<{ ok: false; error: string } | { ok: true; payurl: string }> {
  const env = d.env ?? process.env;
  if (!ctx.isOwner) return { ok: false, error: "forbidden" };
  if (!businessPayEnabled(env, ctx.workspaceId)) return { ok: false, error: "flag_off" };
  if (ctx.plan !== "free") return { ok: false, error: "already_business" };
  if (a.consent !== true) return { ok: false, error: "consent_required" };
  const phone = String(a.buyerPhone ?? "").replace(/[-\s]/g, "");
  if (!String(a.buyerName ?? "").trim() || !/^01[016789]\d{7,8}$/.test(phone)) return { ok: false, error: "invalid_buyer" };
  const ok = await (d.rpc ?? rpc)<boolean>("business_consent_record", { p_ws: ctx.workspaceId, p_account: ctx.accountId, p_version: BUSINESS_CONSENT_VERSION }).catch(() => false);
  if (ok !== true) return { ok: false, error: "unavailable" };
  return (d.register ?? requestCardRegistration)({ isOwner: true, workspaceId: ctx.workspaceId }, { buyerName: a.buyerName, buyerPhone: phone, returnUrl: `${d.baseUrl ?? baseUrl()}/console/${ctx.wsSlug}/settings/plan` }, env);
}
