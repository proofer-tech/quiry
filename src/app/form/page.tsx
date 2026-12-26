import type { Metadata } from "next";
import FamilySection from "@/components/FamilySection";
import { JsonLd } from "@/components/JsonLd";
import SiteFooter from "@/components/SiteFooter";
import { OG_IMAGE_FORM, shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import FormLandingTabs from "./FormLandingTabs";
import { FORM_LANDING_HTML } from "./landing-html";
import "./landing.css";

const TITLE = "설문 폼 만들기, 응답이 쌓이는 설문 CRM - quiry 설문";
const DESC = "설문조사 폼에 견적 요청이 들어온 그 자리에서 답장하세요. 답한 고객과의 대화가 받은 문의에 바로 열려요. 답변은 표로 모으고 CSV로 내려받아요. 설문 하나는 무료예요.";
const URL = "https://form.quiry.me";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: URL, languages: { ko: URL, en: URL + "/en", "x-default": URL } },
  robots: { index: true, follow: true },
  ...shareMeta("ko", TITLE, DESC, URL, OG_IMAGE_FORM),
  // 네이버 서치어드바이저 소유 확인: 환경변수가 있을 때만 meta 가 나간다(link.quiry.me 와 같은 방식, 값은 사이트마다 다르다)
  ...(process.env.FORM_NAVER_SITE_VERIFICATION ? { verification: { other: { "naver-site-verification": process.env.FORM_NAVER_SITE_VERIFICATION } } } : {}),
};

// 화면 FAQ 와 같은 문구를 쓰려고 landing-html 의 details 에서 질문과 답을 뽑는다. 답 속 링크 태그는 글자만 남긴다.
const plain = (h: string) => h.replace(/<[^>]+>/g, "");
const FAQ = [...FORM_LANDING_HTML.matchAll(/<details[^>]*><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map((m) => ({
  "@type": "Question",
  name: plain(m[1]),
  acceptedAnswer: { "@type": "Answer", text: plain(m[2]) },
}));

const LD = [
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "quiry 설문",
    url: URL,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: "ko",
    description: DESC,
    offers: { "@type": "Offer", price: "0", priceCurrency: "KRW" },
  },
  { "@context": "https://schema.org", "@type": "Organization", name: "quiry", url: "https://quiry.me/", logo: "https://quiry.me/icon.svg" },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ },
];

// form.quiry.me / : 시안 FormLanding. 움직임은 FormLandingTabs 가 붙인다(움직임 줄이기면 끝난 모습).
export default function FormLanding() {
  return (
    <div className="fl" lang="ko">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: FORM_LANDING_HTML }} />
      <FamilySection current="form" />
      <SiteFooter L="ko" links={[{ href: "/tally", label: "Tally에서 옮기기" }, { href: "https://link.quiry.me", label: "URL 단축" }]} switchTo />
      <FormLandingTabs />
      {LD.map((d) => <JsonLd key={d["@type"]} data={d} />)}
    </div>
  );
}
