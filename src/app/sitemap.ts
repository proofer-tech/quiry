import type { MetadataRoute } from "next";
import { DEFAULT_BASE_URL } from "@/lib/base-url";
import { MANUAL_SLUGS, manualPath } from "@/lib/manual";

// 공개 페이지만 나열한다. 랜딩은 언어가 쿠키로 정해져 주소가 하나다.
export default function sitemap(): MetadataRoute.Sitemap {
  const B = DEFAULT_BASE_URL;
  const pair = (ko: string, en: string) => [
    { url: B + ko, alternates: { languages: { ko: B + ko, en: B + en } } },
    { url: B + en, alternates: { languages: { ko: B + ko, en: B + en } } },
  ];
  return [
    { url: B + "/" },
    ...pair("/channeltalk", "/en/channeltalk"),
    ...MANUAL_SLUGS.flatMap((s) => pair(manualPath("ko", s), manualPath("en", s))),
  ];
}
