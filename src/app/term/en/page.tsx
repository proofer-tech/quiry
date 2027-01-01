import type { Metadata } from "next";
import { redirect } from "next/navigation";
import FamilySection from "@/components/FamilySection";
import { JsonLd } from "@/components/JsonLd";
import SiteFooter from "@/components/SiteFooter";
import { currentUser } from "@/lib/console-auth";
import { shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import { TERM_PRICE_WON } from "../landing/price-faq";
import { TERM_LANDING_HTML_EN } from "../landing-html-en";
import TermLandingMotion from "../TermLandingMotion";
import "../landing.css";

export const dynamic = "force-dynamic";

const TITLE = "Terms Pages and Consent Records for Vibe-Coded Sites - quiry term";
const DESC = "Add terms of service and privacy consent to your site. Each customer's record shows who agreed to which version and when, and changes can be emailed to them.";
const URL = "https://term.quiry.me/en";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: URL, languages: { ko: "https://term.quiry.me/", en: URL, "x-default": "https://term.quiry.me/" } },
  robots: { index: true, follow: true },
  ...shareMeta("en", TITLE, DESC, URL),
};

// 화면 FAQ 와 같은 문구를 쓰려고 영어 landing-html 의 details 에서 질문과 답을 뽑는다(한국어 / 와 같은 방식).
const FAQ = [...TERM_LANDING_HTML_EN.matchAll(/<details[^>]*><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map((m) => ({
  "@type": "Question",
  name: m[1],
  acceptedAnswer: { "@type": "Answer", text: m[2] },
}));

const offer = (name: string, price: number) => ({ "@type": "Offer", name, price, priceCurrency: "KRW", valueAddedTaxIncluded: false });
const LD = [
  { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "quiry Terms and consent", url: URL, applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "en", description: DESC, offers: [offer("Free", 0), offer("Business", TERM_PRICE_WON)] },
  { "@context": "https://schema.org", "@type": "Organization", name: "quiry", url: "https://quiry.me/", logo: "https://quiry.me/icon.svg" },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ },
];

const MOTION_TEXT = { signup: "Sign up", signedUp: "Signed up", copy: "Copy", copied: "Copied" };

// term.quiry.me/en : 영어 랜딩. 마크업은 한국어와 같고 문구만 landing-html-en.ts 가 바꾼다. html lang 은 proxy 가 x-path-locale 로 en 을 알린다.
export default async function TermLandingEn() {
  if (await currentUser()) redirect("/console");
  return (
    <div className="tl" lang="en">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: TERM_LANDING_HTML_EN }} />
      <FamilySection current="term" L="en" />
      <TermLandingMotion text={MOTION_TEXT} />
      {/* term 호스트의 /en/docs 두 마디 주소도 공개 약관 규칙에 잡혀서 바닥 링크는 quiry.me 로 보낸다 */}
      <SiteFooter L="en" line={false} base="https://quiry.me" switchTo />
      {LD.map((d) => <JsonLd key={d["@type"]} data={d} />)}
    </div>
  );
}
