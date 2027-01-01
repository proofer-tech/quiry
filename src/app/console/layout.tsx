import type { Metadata, Viewport } from "next";

// 콘솔 홈 화면 앱: manifest 와 iOS meta. 고객 위젯(/w, w.js)은 PWA 가 아니라서 scope 가 겹치지 않는다.
// 제목 틀은 루트 레이아웃의 것(호스트별 서비스 이름)을 그대로 쓴다
export const metadata: Metadata = {
  manifest: "/console.webmanifest",
  appleWebApp: { capable: true, title: "quiry", statusBarStyle: "default" },
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { apple: "/brand/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#344FE0" };

export default function ConsoleRoot({ children }: { children: React.ReactNode }) {
  return children;
}
