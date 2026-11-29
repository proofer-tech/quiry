"use client";

import { SpeedInsights } from "@vercel/speed-insights/next";
import { usePathname } from "next/navigation";

// 사이트(랜딩, 로그인, 콘솔)만 측정한다. 고객 사이트 iframe 안의 위젯(/w/)은 제외한다.
export default function SiteSpeedInsights() {
  if ((usePathname() ?? "/").startsWith("/w/")) return null;
  return <SpeedInsights />;
}
