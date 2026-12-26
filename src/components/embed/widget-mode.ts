// quiry 자체 문의 위젯(SiteWidget)을 어느 화면에 어떻게 붙일지 호스트와 경로로 판정한다. 시험은 scripts/test-widget-mode.ts.
export type WidgetMode = "none" | "hidden" | "show"; // 붙이지 않음 / 런처 숨김 / 보임

// term 호스트의 공개 약관(/<ws>/<항목>[/<버전>])과 그 주소를 잘라 연 404(/<ws>)에서 <ws> 자리. next.config.ts 의 tskip 과 같아야 한다(시험이 대조한다)
export const TERM_WS = "(?!(?:_next|api|login|auth|console|brand|brands|fonts|landing|avatars|c|w|m|term)(?:/|$))[^/.]+";
const TERM_PUBLIC = new RegExp(`^/${TERM_WS}(?:/[^/]+)*/?$`, "i");

export function widgetMode(host: string, path: string): WidgetMode {
  const form = /^form\./.test(host), link = /^link\./.test(host);
  // 방문자 화면은 고객의 것이고 고객 사이트의 iframe 으로도 뜨므로 붙이지 않는다: 설문, 짧은 주소 이동과 멈춘 링크, 공개 약관(주소를 잘라 연 404 포함), 수신 거부
  const visitor =
    path.startsWith("/form/f/") || (form && path.startsWith("/f/")) ||
    path.startsWith("/link/go/") || path.startsWith("/link/gone") || (link && /^\/[A-Za-z0-9]{6,12}$/.test(path)) ||
    path.startsWith("/term/p/") || (/^term\./.test(host) && TERM_PUBLIC.test(path)) ||
    path.startsWith("/send/u/") || (/^send\./.test(host) && path.startsWith("/u/"));
  // 위젯 화면과 테마 편집기(편집 중인 위젯을 직접 띄움)
  if (visitor || path.startsWith("/w/") || path === "/c" || path.startsWith("/c/") || path.endsWith("/settings/theme") || path.endsWith("/settings/design")) return "none";
  // 콘솔은 떠 있는 버튼을 숨기고 레일의 문의 버튼이 위젯을 연다. lead 호스트는 모든 화면이 콘솔이고,
  // form 호스트는 랜딩(/)과 방문자 설문을 뺀 나머지가, link 호스트는 /<ws>/links... 가 콘솔이다
  const inConsole = /^lead\./.test(host) || path === "/console" || path.startsWith("/console/") || path.startsWith("/lead/") || (form && path !== "/") || (link && /^\/[^/]+\/links(\/|$)/.test(path));
  return inConsole ? "hidden" : "show";
}
