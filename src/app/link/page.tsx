import type { Metadata } from "next";
import FamilySection from "@/components/FamilySection";
import SiteFooter from "@/components/SiteFooter";
import { shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import LinkLandingMotion from "./LinkLandingMotion";
import { LINK_LANDING_HTML } from "./landing-html";
import "./landing.css";

const TITLE = "단축 URL 만들기, 무료 URL 단축과 QR | quiry 링크";
const DESC = "단축 URL과 QR을 무료로 만들고 클릭 기록을 봅니다. 링크로 들어온 방문자가 문의하면 어느 링크로 왔는지 고객 기록에 붙어요.";
// link.quiry.me 공유 미리보기 1200x630. public/og-link.png 를 바꾸면 v 값을 올린다.
const OG_IMAGE_LINK = { url: "https://link.quiry.me/og-link.png?v=20261206", width: 1200, height: 630 };
const URL = "https://link.quiry.me/";

export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  alternates: { canonical: URL },
  robots: { index: true, follow: true },
  ...shareMeta("ko", TITLE, DESC, URL, OG_IMAGE_LINK),
  // 검색엔진 소유 확인: 환경변수가 있을 때만 meta 가 나간다(없으면 키 자체가 빠진다)
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.NAVER_SITE_VERIFICATION ? { other: { "naver-site-verification": process.env.NAVER_SITE_VERIFICATION } } : {}),
  },
};

// link.quiry.me / : 시안 LinkLanding. 움직임은 LinkLandingMotion 이 붙인다(움직임 줄이기면 끝난 모습).
export default function LinkLanding() {
  return (
    <div className="ll" lang="ko">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: LINK_LANDING_HTML }} />
      <FamilySection current="link" />
      <SiteFooter L="ko" line={false} />
      <LinkLandingMotion />
    </div>
  );
}
