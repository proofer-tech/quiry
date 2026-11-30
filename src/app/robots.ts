import type { MetadataRoute } from "next";
import { DEFAULT_BASE_URL } from "@/lib/base-url";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/console", "/c", "/login", "/w", "/api"] },
    sitemap: `${DEFAULT_BASE_URL}/sitemap.xml`,
  };
}
