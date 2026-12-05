// quiry 표시를 숨길지 판정하는 유일한 자리. Partner 에서 내려가면 저장값과 상관없이 표시한다.
export const hideBrandOf = (ws: { plan?: string | null; hide_brand?: boolean | null } | null | undefined) =>
  ws?.plan === "partner" && ws?.hide_brand === true;
export const isPartnerPlan = (ws: { plan?: string | null } | null | undefined) => ws?.plan === "partner";

// 저장 전 검증. 끄려는데 Partner 가 아니면 사유를 돌려준다(콘솔 액션과 MCP 가 같이 쓴다)
export const hideBrandDenied = (ws: { plan?: string | null }, hide: boolean) => hide && !isPartnerPlan(ws);

// 짧은 링크의 3초 이동 화면을 건너뛸지 판정하는 유일한 자리. 링크마다 끌 수 있고(links.skip_screen) 기본은 보여 준다.
// Partner 에서 내려가면 저장값과 상관없이 화면을 보여 준다.
export const skipScreenOf = (ws: { plan?: string | null } | null | undefined, link: { skip_screen?: boolean | null } | null | undefined) =>
  isPartnerPlan(ws) && link?.skip_screen === true;
// 저장 전 검증. 화면을 끄려는데 Partner 가 아니면 거절한다(콘솔 액션과 MCP 가 link-data 를 거쳐 같이 쓴다)
export const skipScreenDenied = (ws: { plan?: string | null } | null | undefined, skip: boolean | undefined) => skip === true && !isPartnerPlan(ws);
