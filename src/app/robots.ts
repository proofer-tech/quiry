import type { MetadataRoute } from "next";
import { DEFAULT_BASE_URL } from "@/lib/base-url";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // "/c" 처럼 끝을 닫지 않으면 접두어로 맞아 /channeltalk 까지 막힌다(2026-12-01 LinkedIn 미리보기 실패)
      disallow: ["/console", "/c$", "/c/", "/login", "/w$", "/w/", "/api"],
    },
    sitemap: `${DEFAULT_BASE_URL}/sitemap.xml`,
  };
}
