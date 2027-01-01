import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { CHAT_HOST, CHAT_ORIGIN, DEFAULT_BASE_URL, FORM_HOST, LINK_HOST, SEND_HOST, TERM_HOST, formBaseUrl, linkOrigin, sendBaseUrl, termBaseUrl } from "@/lib/base-url";
import { MANUAL_SLUGS, manualPath } from "@/lib/manual";

// 공개 페이지만 나열한다. 랜딩도 / 와 /en 으로 언어별 주소다. link, form, send, term 호스트는 자기 페이지만 낸다.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = (await headers()).get("host") ?? "";
  const link = LINK_HOST.test(host);
  const B = link ? linkOrigin(host) : DEFAULT_BASE_URL;
  const pair = (ko: string, en: string, base = B) => [
    { url: base + ko, alternates: { languages: { ko: base + ko, en: base + en } } },
    { url: base + en, alternates: { languages: { ko: base + ko, en: base + en } } },
  ];
  if (SEND_HOST.test(host)) return pair("/", "/en", sendBaseUrl()); // 센드는 랜딩만 나열한다
  if (TERM_HOST.test(host)) return pair("/", "/en", termBaseUrl()); // 랜딩만. 고객사 약관 페이지는 나열하지 않는다
  if (link) return pair("", "/en"); // 짧은 주소는 나열하지 않는다
  // form 호스트: 폼 랜딩(/ 와 /en)과 Tally 옮기기만. 사이트맵 URL 은 그 사이트 호스트와 같아야 한다(네이버 서치어드바이저 규칙)
  if (FORM_HOST.test(host)) return [...pair("", "/en", formBaseUrl()), { url: formBaseUrl() + "/tally" }];
  // chat 호스트: 문의 랜딩, 채널톡 이관. 사이트맵 URL 은 그 사이트 호스트와 같아야 한다
  if (CHAT_HOST.test(host)) {
    const C = CHAT_ORIGIN;
    const cp = (ko: string, en: string) => [
      { url: C + ko, alternates: { languages: { ko: C + ko, en: C + en } } },
      { url: C + en, alternates: { languages: { ko: C + ko, en: C + en } } },
    ];
    return [...cp("", "/en"), ...cp("/channeltalk", "/en/channeltalk")];
  }
  // quiry.me: 패밀리 첫 화면과 약관, 처리방침만와 매뉴얼(문의 랜딩은 chat 사이트맵)
  return [
    { url: B },
    ...pair("/privacy", "/en/privacy"),
    ...pair("/terms", "/en/terms"),
    ...pair("/terms/dpa", "/en/terms/dpa"),
    ...MANUAL_SLUGS.flatMap((s) => pair(manualPath("ko", s), manualPath("en", s))),
  ];
}
