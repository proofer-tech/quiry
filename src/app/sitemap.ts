import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { DEFAULT_BASE_URL, FORM_HOST, LINK_HOST, SEND_HOST, formBaseUrl, linkOrigin } from "@/lib/base-url";
import { MANUAL_SLUGS, manualPath } from "@/lib/manual";

// 공개 페이지만 나열한다. 랜딩도 / 와 /en 으로 언어별 주소다. link, form 호스트는 자기 페이지만 낸다.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = (await headers()).get("host") ?? "";
  const link = LINK_HOST.test(host);
  const B = link ? linkOrigin(host) : DEFAULT_BASE_URL;
  const pair = (ko: string, en: string) => [
    { url: B + ko, alternates: { languages: { ko: B + ko, en: B + en } } },
    { url: B + en, alternates: { languages: { ko: B + ko, en: B + en } } },
  ];
  if (SEND_HOST.test(host)) return []; // 센드는 공개 페이지가 없다
  if (link) return pair("", "/en"); // 짧은 주소는 나열하지 않는다
  // form 호스트: 폼 랜딩과 Tally 옮기기만. 사이트맵 URL 은 그 사이트 호스트와 같아야 한다(네이버 서치어드바이저 규칙)
  if (FORM_HOST.test(host)) return [{ url: formBaseUrl() }, { url: formBaseUrl() + "/tally" }];
  return [
    ...pair("", "/en"),
    ...pair("/channeltalk", "/en/channeltalk"),
    ...pair("/privacy", "/en/privacy"),
    ...pair("/terms", "/en/terms"),
    ...pair("/terms/dpa", "/en/terms/dpa"),
    ...MANUAL_SLUGS.flatMap((s) => pair(manualPath("ko", s), manualPath("en", s))),
  ];
}
