import type { Metadata, Viewport } from "next";
import SwRegister from "./SwRegister";

// AppManifest 보드의 head 태그: manifest, theme-color, viewport-fit=cover, apple-touch-icon, 앱 제목, 상태 표시줄
export const metadata: Metadata = {
  manifest: "/c/manifest.webmanifest",
  icons: { apple: "/c/icons/apple-touch-icon-180.png" },
  appleWebApp: { title: "콰이어리(quiry)", statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FFFFFF" };

export default function CLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<SwRegister /></>;
}
