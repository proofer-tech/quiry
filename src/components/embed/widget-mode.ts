// quiry 자체 문의 위젯(SiteWidget)을 어느 화면에 어떻게 붙일지 호스트와 경로로 판정한다. 시험은 scripts/test-widget-mode.ts.
// 기준은 누가 그 화면을 쓰다가 오류를 겪고 누구에게 문의해야 하는지다(누가 그리는지, 어느 주소인지가 아니다).
// 사용자(quiry 에 가입해 쓰는 쪽)의 고객이 겪어 사용자에게 문의해야 하면 사용자의 화면이라 붙이지 않고,
// 사용자가 겪어 quiry 에 문의해야 하면 콰이어리의 화면이라 붙인다. 정상 화면이든 오류 화면이든 같다.
export type WidgetMode = "none" | "hidden" | "show"; // 붙이지 않음 / 런처 숨김 / 보임

// term 호스트의 공개 약관(/<ws>/<항목>[/<버전>])에서 <ws> 자리. next.config.ts 의 tskip 과 같아야 한다(시험이 대조한다)
export const TERM_WS = "(?!(?:_next|api|login|auth|console|brand|brands|fonts|landing|avatars|c|w|m|term)(?:/|$))[^/.]+";
const TERM_PUBLIC = new RegExp(`^/${TERM_WS}(?:/[^/]+)+/?$`, "i");
// <ws> 한 마디 주소. /docs, /terms 같은 quiry 화면도 같은 모양이라 오류 화면인지로 가른다
const TERM_ONE = new RegExp(`^/${TERM_WS}/?$`, "i");

// link 호스트에서 짧은 주소로 보지 않는 한 마디 이름(로그인, 콘솔, 정적 파일 등). proxy.ts 도 이 목록을 쓴다
export const LINK_RESERVED = new Set(["login", "console", "brands", "landing", "avatars", "favicon", "robots", "sitemap"]);
// link 호스트에서 실제로 열리는 6자 미만의 quiry 화면. 서버 오류가 나도 사용자가 겪는 화면이다
const LINK_PAGES = new Set(["en", "docs", "terms"]);
// link 호스트의 한 마디 주소: 6~12자는 언제나 짧은 주소이고, 나머지는 잘못 옮기거나 잘라 연 404 일 때만 방문자 화면이다
function linkVisitor(path: string, errPage: boolean) {
  const one = /^\/([^/]+)\/?$/.exec(path)?.[1];
  if (!one || LINK_RESERVED.has(one)) return false;
  return /^[A-Za-z0-9]{6,12}$/.test(one) || (errPage && !LINK_PAGES.has(one));
}

// errPage: 지금 화면이 ErrorScreen 인지. framed: 다른 페이지의 iframe 안인지
export function widgetMode(host: string, path: string, errPage = false, framed = false): WidgetMode {
  const form = /^form\./.test(host), link = /^link\./.test(host);
  // 사용자의 화면: 설문, 짧은 주소 이동과 멈춘 링크, 공개 약관, 수신 거부. 그 주소를 잘라 연 404(link 의 /abc, form 의 /f,
  // send 의 /u, term 의 /<ws>)도 사용자의 고객이 겪는다. 워크스페이스나 토큰이 실제로 있는지는 보지 않고 주소 모양으로 가른다
  const visitor =
    path.startsWith("/term/p/") || (/^term\./.test(host) && (TERM_PUBLIC.test(path) || (errPage && TERM_ONE.test(path)))) ||
    path.startsWith("/send/u/") || (/^send\./.test(host) && (path === "/u" || path.startsWith("/u/"))) ||
    path.startsWith("/form/f/") || (form && (path === "/f" || path.startsWith("/f/"))) ||
    path.startsWith("/link/go/") || path.startsWith("/link/gone") || (link && linkVisitor(path, errPage));
  // 디자인과 테마 설정은 편집 중인 위젯을 직접 띄운다. 오류 화면이면 편집기가 없고 사용자가 겪는 콰이어리의 화면이라 붙인다
  const editor = !errPage && /\/settings\/(theme|design)$/.test(path);
  // 위젯 화면(/w, /c)에는 언제나 붙이지 않는다. term 호스트는 iframe 안이면 어느 화면에도 붙이지 않는다(한 마디 주소의 404 가 늦게 떠도 붙지 않는다)
  if (visitor || (framed && /^term\./.test(host)) || path.startsWith("/w/") || path === "/c" || path.startsWith("/c/") || editor) return "none";
  // 콘솔은 떠 있는 버튼을 숨기고 레일의 문의 버튼이 위젯을 연다. lead 호스트는 모든 화면이 콘솔이고,
  // form 호스트는 랜딩(/)과 방문자 설문을 뺀 나머지가, link 호스트는 /<ws>/links... 가 콘솔이다
  const inConsole = /^lead\./.test(host) || path === "/console" || path.startsWith("/console/") || path.startsWith("/lead/") || (form && path !== "/") || (link && /^\/[^/]+\/links(\/|$)/.test(path));
  // 오류 화면에는 콘솔 레일이 없어 레일 버튼으로 열 수 없으므로 콘솔 경로여도 런처를 보인다
  return inConsole && !errPage ? "hidden" : "show";
}
