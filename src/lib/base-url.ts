// 서비스 주소의 단일 출처. 운영은 PUBLIC_BASE_URL 로 정하고 없으면 이 기본값을 쓴다.
export const DEFAULT_BASE_URL = "https://quiry.me";
export const baseUrl = () => process.env.PUBLIC_BASE_URL ?? DEFAULT_BASE_URL;
// quiry 설문 주소: FORM_BASE_URL 이 있으면 그것, 없으면 서비스 주소 앞에 form. 을 붙인다.
export const formBaseUrl = () => process.env.FORM_BASE_URL ?? baseUrl().replace("://", "://form.");
// quiry link 주소(짧은 링크 link.quiry.me/<hash>): LINK_BASE_URL 이 있으면 그것, 없으면 서비스 주소 앞에 link. 을 붙인다.
export const linkBaseUrl = () => process.env.LINK_BASE_URL ?? baseUrl().replace("://", "://link.");
export const shortUrl = (hash: string) => `${linkBaseUrl()}/${hash}`;
// quiry 센드 주소(send.quiry.me): SEND_BASE_URL 이 있으면 그것, 없으면 서비스 주소 앞에 send. 를 붙인다.
export const sendBaseUrl = () => process.env.SEND_BASE_URL ?? baseUrl().replace("://", "://send.");
// quiry 약관과 동의 주소(term.quiry.me): TERM_BASE_URL 이 있으면 그것, 없으면 서비스 주소 앞에 term. 을 붙인다.
export const termBaseUrl = () => process.env.TERM_BASE_URL ?? baseUrl().replace("://", "://term.");
// quiry 고객 주소(lead.quiry.me): LEAD_BASE_URL 이 있으면 그것, 없으면 서비스 주소 앞에 lead. 를 붙인다.
export const leadBaseUrl = () => process.env.LEAD_BASE_URL ?? baseUrl().replace("://", "://lead.");
// quiry 챗 주소(chat.quiry.me): CHAT_BASE_URL 이 있으면 그것, 없으면 서비스 주소 앞에 chat. 을 붙인다.
export const chatBaseUrl = () => process.env.CHAT_BASE_URL ?? baseUrl().replace("://", "://chat.");
// 검색용 문의 주소(canonical, sitemap, og): 환경과 무관하게 운영 도메인으로 고정한다(DEFAULT_BASE_URL 앞에 chat.)
export const CHAT_ORIGIN = DEFAULT_BASE_URL.replace("://", "://chat.");
// 챗 호스트 판정(문의 앱: 콘솔, 위젯, 문의 페이지, 랜딩, 매뉴얼이 quiry.me 와 같은 경로로 열린다. 다시 쓰기 없음)
export const CHAT_HOST = /^chat\.(quiry\.me|localhost)(:\d+)?$/i;
// 고객 호스트 판정(next.config 의 lead 다시 쓰기와 같은 호스트)
export const LEAD_HOST = /^lead\.(quiry\.me|localhost)(:\d+)?$/i;
// 센드 호스트 판정(next.config 의 send 다시 쓰기와 같은 호스트)
export const SEND_HOST = /^send\.(quiry\.me|localhost)(:\d+)?$/i;
// 약관과 동의 호스트 판정(next.config 의 term 다시 쓰기와 같은 호스트)
export const TERM_HOST = /^term\.(quiry\.me|localhost)(:\d+)?$/i;
// link 호스트 판정(프록시와 robots/sitemap 이 같이 쓴다)
export const LINK_HOST = /^link\.(quiry\.me|localhost)(:\d+)?$/i;
// quiry 설문 호스트 판정(robots/sitemap 이 호스트별로 갈라 쓴다. next.config 의 form 다시 쓰기와 같은 호스트)
export const FORM_HOST = /^form\.(quiry\.me|localhost)(:\d+)?$/i;
// link 호스트 요청의 출처 주소: 환경변수가 아니라 요청 호스트에서 만든다(운영 link.quiry.me 로 고정된다)
export const linkOrigin = (host: string) => `${/^link\.localhost/i.test(host) ? "http" : "https"}://${host.toLowerCase()}`;
// 로그인 콜백이 돌아갈 수 있는 호스트: quiry.me, form., link., 로컬, 그리고 PUBLIC_BASE_URL 의 호스트
const ALLOWED_HOST = /^(form\.|link\.|send\.|term\.|lead\.|chat\.)?(quiry\.me|localhost)(:\d+)?$/i;
// 로그인 뒤 돌아갈 출처: 요청 호스트(프록시 뒤면 x-forwarded-host)로 만들고, 허용 밖이면 서비스 주소로 대체한다
export function callbackOrigin(host: string | null, forwarded?: string | null): string {
  const h = (forwarded?.split(",")[0] || host || "").trim().toLowerCase();
  let own = "";
  try { own = new URL(baseUrl()).host.toLowerCase(); } catch { /* 기본값 사용 */ }
  if (!h || !(ALLOWED_HOST.test(h) || h === own)) return baseUrl();
  return `${/^([a-z]+\.)?localhost/.test(h) ? "http" : "https"}://${h}`;
}
// 콘솔 입구에서 워크스페이스로 들어가는 경로: 호스트별 서비스 콘솔(chat 인박스, form 설문 목록, link 링크 목록 /console/<ws>/links).
// 그 밖의 호스트(quiry.me)는 /auth/enter 를 거쳐 패밀리 포털(/console)로 가며 /auth/enter 가 고른 워크스페이스를 q_last_ws 쿠키에 남긴다.
// keep 이면 호스트와 무관하게 인박스로 간다(초대 수락, 소유자 지정처럼 워크스페이스에 들어가야 처리되는 흐름)
export function enterPath(host: string | null, slug: string, keep = false): string {
  const h = host ?? "";
  if (LINK_HOST.test(h)) return `/console/${slug}/links`;
  if (FORM_HOST.test(h) || TERM_HOST.test(h) || SEND_HOST.test(h) || LEAD_HOST.test(h)) return `/console/${slug}`;
  return keep || CHAT_HOST.test(h) ? `/console/${slug}/inbox` : `/auth/enter?ws=${encodeURIComponent(slug)}`;
}

// 고객 화면 주소(상대): 고객 호스트 안의 경로. 목록 /console/<ws>, 상세 /console/<ws>/contacts/<id>, 필드와 태그 /console/<ws>/fields, 가져오기와 내보내기 /console/<ws>/import
export const leadPath = (ws: string, sub = "") => `/console/${ws}${sub}`;
// 예전 콘솔 주소(/console/<ws>/contacts...)가 넘어갈 새 주소(절대). rest 는 "" 또는 "/<id>"
export const leadUrl = (ws: string, rest = "") => `${leadBaseUrl()}/console/${ws}${rest ? `/contacts${rest}` : ""}`;
// 전체 설정(워크스페이스, 연동, 웹훅, 약관과 개인정보, 사이트, 멤버, 권한 그룹, API 토큰, 내 알림, 내 정보): 어느 앱에서 열어도 quiry.me 의 패밀리 레일(?app=family)에서 연다
const FAMILY_SETTINGS = /^\/console\/([^/]+)\/settings\/(profile|workspace|integrations|webhooks|legal|sites|members|groups|tokens|me\/notifications)(\/.*)?$/;
export const familySettingsUrl = (ws: string, sub: string) => `${baseUrl()}/console/${ws}/settings${sub}?app=family`;
export const profileUrl = (ws: string) => familySettingsUrl(ws, "/profile");
// 전체 설정 주소 정리(프록시): chat 호스트에서 열면 quiry.me 로, 그 밖의 호스트에서 ?app=family 가 아니면 같은 호스트의 ?app=family 로 보낸다. 다른 쿼리는 그대로 둔다.
// 돌려줄 것이 없으면 null(그대로 연다). chat 이 아니면 상대 주소라 미리 보기 배포에서도 호스트가 바뀌지 않는다
export function profileRedirect(host: string, path: string, search: string): string | null {
  if (!FAMILY_SETTINGS.test(path)) return null;
  const q = new URLSearchParams(search);
  const chat = CHAT_HOST.test(host);
  if (!chat && q.get("app") === "family") return null;
  q.set("app", "family");
  const to = `${path.replace(/\/$/, "")}?${q}`;
  return chat ? `${baseUrl()}${to}` : to;
}
// 매뉴얼(/docs, /en/docs 와 그 하위)은 quiry.me 에서 연다. chat 호스트로 들어오면 quiry.me 의 같은 경로로 보낸다(쿼리 유지). 아니면 null
// 목적지 호스트가 chat 이 아니라 고리가 생기지 않는다
export function docsRedirect(host: string, path: string, search: string): string | null {
  if (!CHAT_HOST.test(host) || !/^(\/en)?\/docs(\/|$)/.test(path)) return null;
  return `${baseUrl()}${path}${search}`;
}
// 계정 메일(로그인 링크, 이메일 변경 확인)이 돌아올 출처: chat 에서 눌러도 quiry.me 로 돌아온다. 그 밖의 호스트는 그대로
export const accountOrigin = (origin: string) => (CHAT_HOST.test(new URL(origin).host) ? baseUrl() : origin);

/** 호스트가 chat, form, link, send, term, lead 면 quiry.me 쪽 출처와 chat 여부를, 아니면 null(상대 주소 그대로) */
export function errorHome(protocol: string, host: string) {
  const m = /^(chat|form|link|send|term|lead)\.(.+)$/i.exec(host);
  return m ? { origin: `${protocol}//${m[2]}`, chat: m[1].toLowerCase() === "chat" } : null;
}
// 요금제 화면 주소: from 은 어느 화면에서 왔는지(term 등). Business 로 바꾸기 버튼과 한도 안내가 같은 함수로 만든다
// planPath 는 상대 주소(클라이언트 컴포넌트용, PUBLIC_BASE_URL 이 없는 곳), planUrl 은 절대 주소(서버용)
export const planPath = (ws: string, from?: string) => `/console/${ws}/settings/plan${from ? `?from=${encodeURIComponent(from)}` : ""}`;
export const planUrl = (ws: string, from?: string) => `${baseUrl()}${planPath(ws, from)}`;
