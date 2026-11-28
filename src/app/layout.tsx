import type { Metadata } from "next";
import "./globals.css";
import SiteWidget from "@/components/embed/SiteWidget";

export const metadata: Metadata = {
  title: "프루퍼 문의",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}<SiteWidget /></body>
    </html>
  );
}
