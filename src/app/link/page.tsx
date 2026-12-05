import type { Metadata } from "next";
import FamilySection from "@/components/FamilySection";
import SiteFooter from "@/components/SiteFooter";
import { shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import LinkLandingMotion from "./LinkLandingMotion";
import { LINK_LANDING_HTML } from "./landing-html";
import "./landing.css";

const TITLE = "quiry 링크 - 링크를 누른 사람이 고객이 됐는지 아시나요?";
const DESC = "짧은 링크와 QR에 어디서 왔는지 담아 두세요. 그 방문자가 문의를 남기면 고객 기록에 링크가 같이 붙어요.";
const URL = "https://link.quiry.me";

export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  alternates: { canonical: URL },
  robots: { index: true, follow: true },
  ...shareMeta("ko", TITLE, DESC, URL),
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
