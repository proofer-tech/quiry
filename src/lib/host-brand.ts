import { CHAT_HOST, FORM_HOST, LEAD_HOST, LINK_HOST, SEND_HOST, TERM_HOST } from "@/lib/base-url";
import { t, type Locale } from "@/lib/i18n";

// 페이지 제목과 og:site_name 에 붙는 서비스 이름의 단일 출처. 이름 글자는 i18n 의 title.name.* 이고 로고, 본문의 quiry 와 따로 간다
const HOSTS = [["chat", CHAT_HOST], ["form", FORM_HOST], ["link", LINK_HOST], ["send", SEND_HOST], ["term", TERM_HOST], ["lead", LEAD_HOST]] as const;

// 요청 호스트의 서비스 이름(로그인, 404, 한국어 제목). 매뉴얼(/docs)은 경로가 우선이다
export function hostBrand(host: string | null, locale: Locale, path = ""): string {
  const key = /^\/docs(\/|$)/.test(path) ? "docs" : HOSTS.find(([, re]) => re.test(host ?? ""))?.[0] ?? "quiry";
  return t(locale, `title.name.${key}`);
}
// 제목 틀과 og:site_name 용: 영어는 호스트와 무관하게 quiry
export const titleBrand = (host: string | null, locale: Locale, path = "") => hostBrand(locale === "en" ? null : host, locale, locale === "en" ? "" : path);
// 호스트 브랜드를 붙인 절대 제목(루트 템플릿을 타지 않는다)
export const hostTitle = (name: string, host: string | null, locale: Locale) => ({ absolute: `${name} - ${hostBrand(host, locale)}` });
// 루트 템플릿을 타지 않고 그 화면의 언어로 이름을 붙이는 제목(화면 언어가 쿠키와 다를 수 있는 공개 화면용)
export function brandedMeta(name: string | null, host: string | null, locale: Locale) {
  const brand = titleBrand(host, locale);
  return { title: { absolute: name ? `${name} - ${brand}` : brand }, openGraph: { siteName: brand } };
}
