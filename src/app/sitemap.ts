import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { DEFAULT_BASE_URL, LINK_HOST, linkOrigin } from "@/lib/base-url";
import { MANUAL_SLUGS, manualPath } from "@/lib/manual";

// 공개 페이지만 나열한다. 랜딩도 / 와 /en 으로 언어별 주소다.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = (await headers()).get("host") ?? "";
  const link = LINK_HOST.test(host);
  const B = link ? linkOrigin(host) : DEFAULT_BASE_URL;
  const pair = (ko: string, en: string) => [
    { url: B + ko, alternates: { languages: { ko: B + ko, en: B + en } } },
    { url: B + en, alternates: { languages: { ko: B + ko, en: B + en } } },
  ];
  if (link) return pair("", "/en"); // 짧은 주소는 나열하지 않는다
  return [
    ...pair("", "/en"),
    ...pair("/channeltalk", "/en/channeltalk"),
    ...pair("/privacy", "/en/privacy"),
    ...pair("/terms", "/en/terms"),
    ...pair("/terms/dpa", "/en/terms/dpa"),
    { url: "https://form.quiry.me/tally" },
    ...MANUAL_SLUGS.flatMap((s) => pair(manualPath("ko", s), manualPath("en", s))),
  ];
}
