import type { Metadata } from "next";
import FamilySection from "@/components/FamilySection";
import SiteFooter from "@/components/SiteFooter";
import { shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import LinkLandingMotion from "../LinkLandingMotion";
import { LINK_LANDING_HTML_EN } from "../landing-html-en";
import "../landing.css";

const TITLE = "Free URL Shortener with QR Codes | quiry link";
const DESC = "Shorten URLs and make QR codes for free. When a visitor from your link sends an inquiry, quiry shows which link brought them.";
const URL = "https://link.quiry.me/en";

export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  alternates: { canonical: URL, languages: { ko: "https://link.quiry.me/", en: URL, "x-default": "https://link.quiry.me/" } },
  robots: { index: true, follow: true },
  ...shareMeta("en", TITLE, DESC, URL, { url: "https://link.quiry.me/og-link.png?v=20261206", width: 1200, height: 630 }),
};

// link.quiry.me/en : 영어 랜딩. 마크업은 한국어와 같고 문구만 landing-html-en.ts 가 바꾼다. html lang 은 proxy 가 x-path-locale 로 en 을 알린다.
export default function LinkLandingEn() {
  return (
    <div className="ll" lang="en">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: LINK_LANDING_HTML_EN }} />
      <FamilySection current="link" L="en" />
      <SiteFooter L="en" line={false} switchTo />
      <LinkLandingMotion L="en" />
    </div>
  );
}
