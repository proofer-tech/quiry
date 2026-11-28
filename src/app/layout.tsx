import type { Metadata } from "next";
import "./globals.css";
import { cookies } from "next/headers";
import { isLocale } from "@/lib/i18n";
import SiteWidget from "@/components/embed/SiteWidget";

export const metadata: Metadata = {
  title: "프루퍼 문의",
  robots: { index: false, follow: false },
};

// html lang: 콘솔은 내 정보에서 저장할 때 심은 q_locale 쿠키를 따르고, 없으면 ko
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const c = (await cookies()).get("q_locale")?.value;
  return (
    <html lang={isLocale(c) ? c : "ko"}>
      <body>{children}<SiteWidget /></body>
    </html>
  );
}
