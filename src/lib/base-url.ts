// 서비스 주소의 단일 출처. 운영은 PUBLIC_BASE_URL 로 정하고 없으면 이 기본값을 쓴다.
export const DEFAULT_BASE_URL = "https://quiry.me";
export const baseUrl = () => process.env.PUBLIC_BASE_URL ?? DEFAULT_BASE_URL;
// quiry 폼 주소: FORM_BASE_URL 이 있으면 그것, 없으면 서비스 주소 앞에 form. 을 붙인다.
export const formBaseUrl = () => process.env.FORM_BASE_URL ?? baseUrl().replace("://", "://form.");
// quiry link 주소(짧은 링크 link.quiry.me/<hash>): LINK_BASE_URL 이 있으면 그것, 없으면 서비스 주소 앞에 link. 을 붙인다.
export const linkBaseUrl = () => process.env.LINK_BASE_URL ?? baseUrl().replace("://", "://link.");
export const shortUrl = (hash: string) => `${linkBaseUrl()}/${hash}`;
// link 호스트 판정(프록시와 robots/sitemap 이 같이 쓴다)
export const LINK_HOST = /^link\.(quiry\.me|localhost)(:\d+)?$/i;
// quiry 폼 호스트 판정(robots/sitemap 이 호스트별로 갈라 쓴다. next.config 의 form 다시 쓰기와 같은 호스트)
export const FORM_HOST = /^form\.(quiry\.me|localhost)(:\d+)?$/i;
// link 호스트 요청의 출처 주소: 환경변수가 아니라 요청 호스트에서 만든다(운영 link.quiry.me 로 고정된다)
export const linkOrigin = (host: string) => `${/^link\.localhost/i.test(host) ? "http" : "https"}://${host.toLowerCase()}`;
