// quiry 표시를 숨길지 판정하는 유일한 자리. Partner 에서 내려가면 저장값과 상관없이 표시한다.
export const hideBrandOf = (ws: { plan?: string | null; hide_brand?: boolean | null } | null | undefined) =>
  ws?.plan === "partner" && ws?.hide_brand === true;
export const isPartnerPlan = (ws: { plan?: string | null } | null | undefined) => ws?.plan === "partner";

// 저장 전 검증. 끄려는데 Partner 가 아니면 사유를 돌려준다(콘솔 액션과 MCP 가 같이 쓴다)
export const hideBrandDenied = (ws: { plan?: string | null }, hide: boolean) => hide && !isPartnerPlan(ws);
