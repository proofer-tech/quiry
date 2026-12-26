import type { Metadata } from "next";
import FamilySection from "@/components/FamilySection";
import { JsonLd } from "@/components/JsonLd";
import SiteFooter from "@/components/SiteFooter";
import { OG_IMAGE_FORM, shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import FormLandingTabs from "../FormLandingTabs";
import { FORM_LANDING_HTML_EN } from "../landing-html-en";
import "../landing.css";

const TITLE = "Survey Form Builder with Replies in Your Inbox - quiry form";
const DESC = "Reply to a quote request survey right where it comes in. A chat with the customer who answered opens in Inbox. Answers collect in a table you can download as CSV. One survey is free.";
const URL = "https://form.quiry.me/en";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: URL, languages: { ko: "https://form.quiry.me", en: URL, "x-default": "https://form.quiry.me" } },
  robots: { index: true, follow: true },
  ...shareMeta("en", TITLE, DESC, URL, OG_IMAGE_FORM),
};

// 화면 FAQ 와 같은 문구를 쓰려고 landing-html 의 details 에서 질문과 답을 뽑는다. 답 속 링크 태그는 글자만 남긴다.
const plain = (h: string) => h.replace(/<[^>]+>/g, "");
const FAQ = [...FORM_LANDING_HTML_EN.matchAll(/<details[^>]*><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map((m) => ({
  "@type": "Question",
  name: plain(m[1]),
  acceptedAnswer: { "@type": "Answer", text: plain(m[2]) },
}));

const LD = [
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "quiry form",
    url: URL,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: "en",
    description: DESC,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  },
  { "@context": "https://schema.org", "@type": "Organization", name: "quiry", url: "https://quiry.me/", logo: "https://quiry.me/icon.svg" },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ },
];

// form.quiry.me/en : 영어 랜딩. 마크업은 한국어와 같고 문구는 landing-html-en.ts 에 있다. html lang 은 proxy 가 x-path-locale 로 en 을 알린다.
export default function FormLandingEn() {
  return (
    <div className="fl" lang="en">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: FORM_LANDING_HTML_EN }} />
      <FamilySection current="form" L="en" />
      <SiteFooter L="en" links={[{ href: "/tally", label: "Move from Tally" }, { href: "https://link.quiry.me/en", label: "URL shortener" }]} switchTo />
      <FormLandingTabs L="en" />
      {LD.map((d) => <JsonLd key={d["@type"]} data={d} />)}
    </div>
  );
}
