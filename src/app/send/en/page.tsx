import type { Metadata } from "next";
import { redirect } from "next/navigation";
import FamilySection from "@/components/FamilySection";
import { JsonLd } from "@/components/JsonLd";
import SiteFooter from "@/components/SiteFooter";
import { currentUser } from "@/lib/console-auth";
import { shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import SendLandingMotion from "../SendLandingMotion";
import { SEND_LANDING_HTML_EN } from "../landing-html-en";
import "../landing.css";

export const dynamic = "force-dynamic";

const TITLE = "Email your customers from their records - quiry send";
const DESC = "Pick recipients from your customer records and send email. See opens and clicks, and get replies in your inbox.";
const URL = "https://send.quiry.me/en";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: URL, languages: { ko: "https://send.quiry.me/", en: URL, "x-default": "https://send.quiry.me/" } },
  robots: { index: true, follow: true },
  ...shareMeta("en", TITLE, DESC, URL, { url: "https://send.quiry.me/og-send.png?v=20261220", width: 1200, height: 630 }),
};

// 화면 FAQ 와 같은 문구를 쓰려고 영어 landing-html 의 details 에서 질문과 답을 뽑는다(한국어 / 와 같은 방식).
const FAQ = [...SEND_LANDING_HTML_EN.matchAll(/<details[^>]*><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map((m) => ({
  "@type": "Question",
  name: m[1],
  acceptedAnswer: { "@type": "Answer", text: m[2] },
}));

const LD = [
  { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "quiry send", url: URL, applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "en", description: DESC },
  { "@context": "https://schema.org", "@type": "Organization", name: "quiry", url: "https://quiry.me/", logo: "https://quiry.me/icon.svg" },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ },
];

// send.quiry.me/en : 영어 랜딩. 마크업은 한국어와 같고 문구만 landing-html-en.ts 가 바꾼다. html lang 은 proxy 가 x-path-locale 로 en 을 알린다.
export default async function SendLandingEn() {
  if (await currentUser()) redirect("/console");
  return (
    <div className="ll" lang="en">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: SEND_LANDING_HTML_EN }} />
      <FamilySection current="send" L="en" />
      <SiteFooter L="en" line={false} switchTo />
      <SendLandingMotion L="en" />
      {LD.map((d) => <JsonLd key={d["@type"]} data={d} />)}
    </div>
  );
}
