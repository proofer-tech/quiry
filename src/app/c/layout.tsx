import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { titleBrand } from "@/lib/host-brand";
import { anonLocale } from "@/lib/locale";
import SwRegister from "./SwRegister";
import { t } from "@/lib/i18n";

// AppManifest 보드의 head 태그: manifest, theme-color, viewport-fit=cover, apple-touch-icon, 앱 제목, 상태 표시줄
const base: Metadata = {
  manifest: "/c/manifest.webmanifest",
  icons: { apple: "/c/icons/apple-touch-icon-180.png" },
  appleWebApp: { title: t("ko", "app.signin.appName"), statusBarStyle: "default" },
};
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const brand = titleBrand(h.get("host"), anonLocale(h.get("accept-language")));
  return { ...base, title: { absolute: brand, template: `%s - ${brand}` }, openGraph: { siteName: brand } };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FFFFFF" };

export default function CLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<SwRegister /></>;
}
