import type { Metadata } from "next";
import "./globals.css";
import { cookies } from "next/headers";
import { headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { accountLocale, anonLocale } from "@/lib/locale";
import { titleBrand } from "@/lib/host-brand";
import { currentUser } from "@/lib/console-auth";
import { db } from "@/lib/db";
import { META_BASE } from "@/lib/seo";
import SiteWidget from "@/components/embed/SiteWidget";
import SiteAnalytics from "@/components/SiteAnalytics";
import SiteSpeedInsights from "@/components/SiteSpeedInsights";

// 콘솔 화면 제목의 앞부분은 계정 언어라, 쿠키가 없으면 뒤의 서비스 이름도 계정 언어를 따른다
async function savedLocale() {
  const u = await currentUser().catch(() => null);
  if (!u) return null;
  const { data } = await db().from("accounts").select("locale").eq("id", u.id).maybeSingle();
  return data ? accountLocale(data.locale) : null;
}

export async function generateMetadata(): Promise<Metadata> {
  const c = (await cookies()).get("q_locale")?.value;
  const h = await headers();
  const locale = isLocale(c) ? c : (await savedLocale()) ?? anonLocale(h.get("accept-language"));
  const brand = titleBrand(h.get("host"), locale);
  return { metadataBase: META_BASE, title: { default: brand, template: `%s - ${brand}` }, applicationName: t(locale, "common.app.title"), openGraph: { siteName: brand }, robots: { index: false, follow: false } };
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
