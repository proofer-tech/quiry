import type { Metadata } from "next";
import "./globals.css";
import { cookies } from "next/headers";
import { headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { META_BASE } from "@/lib/seo";
import SiteWidget from "@/components/embed/SiteWidget";
import SiteAnalytics from "@/components/SiteAnalytics";
import SiteSpeedInsights from "@/components/SiteSpeedInsights";

export async function generateMetadata(): Promise<Metadata> {
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  return { metadataBase: META_BASE, title: { default: t(locale, "common.app.title"), template: `%s - ${t(locale, "common.app.title")}` }, applicationName: t(locale, "common.app.title"), openGraph: { siteName: t(locale, "common.app.title") }, robots: { index: false, follow: false } };
}

// html lang: 콘솔은 내 정보에서 저장할 때 심은 q_locale 쿠키를 따르고, 없으면 ko
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // /en 경로는 쿠키보다 경로가 우선이다(프록시가 x-path-locale 을 심는다)
  const c = (await headers()).get("x-path-locale") ?? (await cookies()).get("q_locale")?.value;
  return (
    <html lang={isLocale(c) ? c : "ko"}>
      <body>{children}<SiteWidget /><SiteAnalytics /><SiteSpeedInsights /></body>
    </html>
  );
}
