import { hasFeature, type PlanRef } from "./plan-table";
// quiry 표시를 숨길지 판정하는 유일한 자리. app 은 그 표시가 속한 앱(chat: 문의 위젯과 알림 메일, send: 발송 메일, form: 폼, term: 약관 페이지).
// Business+ 이거나 그 앱의 개별팩이 있을 때만 저장값을 따르고, 아니면 저장값과 상관없이 표시한다.
export type BrandApp = "chat" | "send" | "form" | "term";
export const BRAND_APPS: BrandApp[] = ["chat", "send", "form", "term"];
type BrandWs = Exclude<PlanRef, string | null | undefined> & { hide_brand?: boolean | null };
export const canHideBrand = (ws: PlanRef, app: BrandApp) => hasFeature(ws, `hide_brand_${app}`);
export const hideBrandOf = (ws: BrandWs | null | undefined, app: BrandApp) => canHideBrand(ws, app) && ws?.hide_brand === true;

// 저장 전 검증. 설정은 워크스페이스에 하나라서 어느 앱이든 하나도 못 끄면 거절한다(콘솔 액션과 MCP 가 같이 쓴다)
export const canHideBrandAny = (ws: PlanRef) => BRAND_APPS.some((a) => canHideBrand(ws, a));
export const hideBrandDenied = (ws: PlanRef, hide: boolean) => hide && !canHideBrandAny(ws);

// 짧은 링크의 3초 이동 화면을 건너뛸지 판정하는 유일한 자리. 링크마다 끌 수 있고(links.skip_screen) 기본은 보여 준다.
// Business 에서 내려가면 저장값과 상관없이 화면을 보여 준다.
export const skipScreenOf = (ws: { plan?: string | null; plan_override?: unknown } | null | undefined, link: { skip_screen?: boolean | null } | null | undefined) =>
  hasFeature(ws, "link_no_interstitial") && link?.skip_screen === true;
// 저장 전 검증. 화면을 끄려는데 Business 가 아니면 거절한다(콘솔 액션과 MCP 가 link-data 를 거쳐 같이 쓴다)
export const skipScreenDenied = (ws: { plan?: string | null; plan_override?: unknown } | null | undefined, skip: boolean | undefined) => skip === true && !hasFeature(ws, "link_no_interstitial");
