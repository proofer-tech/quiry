import type { Metadata, Viewport } from "next";

// 콘솔 홈 화면 앱: manifest 와 iOS meta. 고객 위젯(/w, w.js)은 PWA 가 아니라서 scope 가 겹치지 않는다.
export const metadata: Metadata = {
  title: { default: "quiry", template: "%s - quiry" },
  manifest: "/console.webmanifest",
  appleWebApp: { capable: true, title: "quiry", statusBarStyle: "default" },
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { apple: "/brand/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#344FE0" };

export default function ConsoleRoot({ children }: { children: React.ReactNode }) {
  return children;
}
