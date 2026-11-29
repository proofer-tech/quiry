"use client";

import { Analytics } from "@vercel/analytics/next";
import { usePathname } from "next/navigation";

// 사이트(랜딩, 로그인, 콘솔)만 집계한다. 고객 사이트 iframe 안의 위젯(/w/)은 제외한다.
export default function SiteAnalytics() {
  if ((usePathname() ?? "/").startsWith("/w/")) return null;
  return <Analytics />;
}
