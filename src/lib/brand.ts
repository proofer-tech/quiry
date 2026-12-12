// quiry 표시를 숨길지 판정하는 유일한 자리. Partner 에서 내려가면 저장값과 상관없이 표시한다.
export const hideBrandOf = (ws: { plan?: string | null; hide_brand?: boolean | null } | null | undefined) =>
  ws?.plan === "partner" && ws?.hide_brand === true;
export const isPartnerPlan = (ws: { plan?: string | null } | null | undefined) => ws?.plan === "partner";

// 저장 전 검증. 끄려는데 Partner 가 아니면 사유를 돌려준다(콘솔 액션과 MCP 가 같이 쓴다)
export const hideBrandDenied = (ws: { plan?: string | null }, hide: boolean) => hide && !isPartnerPlan(ws);

// 짧은 링크의 이동 대기 시간을 정하는 유일한 자리. Free 는 3초 이동 화면, Partner 는 0초(화면 없이 바로 302).
// ponytail: links.skip_screen 저장값은 더 이상 판정에 쓰지 않는다. 열은 지우지 않고 둔다
export const skipScreenOf = (ws: { plan?: string | null } | null | undefined) => isPartnerPlan(ws);
// 저장 전 검증. 화면을 끄려는데 Partner 가 아니면 거절한다(콘솔 액션과 MCP 가 link-data 를 거쳐 같이 쓴다)
export const skipScreenDenied = (ws: { plan?: string | null } | null | undefined, skip: boolean | undefined) => skip === true && !isPartnerPlan(ws);
