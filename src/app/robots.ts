import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { CHAT_HOST, CHAT_ORIGIN, DEFAULT_BASE_URL, FORM_HOST, LINK_HOST, SEND_HOST, TERM_HOST, formBaseUrl, linkOrigin, sendBaseUrl, termBaseUrl } from "@/lib/base-url";

// link 호스트는 랜딩(/ 와 /en)만 열고 짧은 주소(/<hash>)는 막지 않는다. 호스트를 읽으므로 요청마다 만든다.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host") ?? "";
  // send 호스트: 랜딩(/ 와 /en)만 열고 콘솔, 받는 사람 화면(/u/<토큰>, 수신 거부), 로그인, api 는 막는다
  if (SEND_HOST.test(host)) {
    return {
      rules: { userAgent: "*", allow: "/", disallow: ["/console", "/u/", "/login", "/api"] },
      sitemap: `${sendBaseUrl()}/sitemap.xml`,
    };
  }
  // term 호스트: 랜딩과 고객사 공개 약관(/<ws>/...)은 연다. 워크스페이스 주소가 login, api 로 시작할 수 있어 접두어를 닫아서 막는다
  if (TERM_HOST.test(host)) {
    return {
      rules: { userAgent: "*", allow: "/", disallow: ["/console$", "/console/", "/console?", "/login$", "/login/", "/login?", "/api$", "/api/"] },
      sitemap: `${termBaseUrl()}/sitemap.xml`,
    };
  }
  if (LINK_HOST.test(host)) {
    return { rules: { userAgent: "*", allow: "/" }, sitemap: `${linkOrigin(host)}/sitemap.xml` };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // "/c" 처럼 끝을 닫지 않으면 접두어로 맞아 /channeltalk 까지 막힌다(2026-12-01 LinkedIn 미리보기 실패)
      disallow: ["/console", "/c$", "/c/", "/login", "/w$", "/w/", "/api"],
    },
    // form, chat 호스트는 자기 사이트맵을 가리킨다(같은 앱이라 막는 경로는 같다)
    sitemap: `${FORM_HOST.test(host) ? formBaseUrl() : CHAT_HOST.test(host) ? CHAT_ORIGIN : DEFAULT_BASE_URL}/sitemap.xml`,
  };
}
