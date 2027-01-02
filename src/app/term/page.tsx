import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/console-auth";
import { JsonLd } from "@/components/JsonLd";
import FamilySection from "@/components/FamilySection";
import SiteFooter from "@/components/SiteFooter";
import { shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import { TERM_LANDING_HTML } from "./landing-html";
import TermLandingMotion from "./TermLandingMotion";
import { TERM_PRICE_WON } from "./landing/price-faq";
import "./landing.css";

export const dynamic = "force-dynamic";

const TITLE = "바이브코딩 약관 페이지 만들기 - 콰이어리 약관과 동의";
const DESC = "이용약관과 개인정보 동의를 사이트에 붙이세요. 누가 언제 어느 버전에 동의했는지 고객마다 남고, 약관이 바뀌면 동의한 고객에게 메일로 알립니다.";
const URL = "https://term.quiry.me/";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: URL, languages: { ko: URL, en: URL + "en", "x-default": URL } },
  robots: { index: true, follow: true },
  verification: { other: { "naver-site-verification": "097474847bb9a9aa4588035ded9ea3375580a921" } },
  ...shareMeta("ko", TITLE, DESC, URL),
};

// 화면 FAQ 와 같은 문구를 쓰려고 landing-html 의 details 에서 질문과 답을 뽑는다.
const FAQ = [...TERM_LANDING_HTML.matchAll(/<details[^>]*><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map((m) => ({
  "@type": "Question",
  name: m[1],
  acceptedAnswer: { "@type": "Answer", text: m[2] },
}));

const offer = (name: string, price: number) => ({ "@type": "Offer", name, price, priceCurrency: "KRW", valueAddedTaxIncluded: false });
const LD = [
  { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "quiry 약관과 동의", url: URL, applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "ko", description: DESC, offers: [offer("Free", 0), offer("Business", TERM_PRICE_WON)] },
  { "@context": "https://schema.org", "@type": "Organization", name: "quiry", url: "https://quiry.me/", logo: "https://quiry.me/icon.svg" },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ },
];

// term.quiry.me / : 로그인한 사람은 워크스페이스 입구(/console)로, 아니면 랜딩. 시안 TermLanding.
export default async function TermLanding() {
  if (await currentUser()) redirect("/console");
  return (
    <div className="tl" lang="ko">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: TERM_LANDING_HTML }} />
      <FamilySection current="term" />
      <TermLandingMotion />
      {/* term 호스트의 /docs 아래 두 마디 주소는 공개 약관 규칙에 잡혀서 바닥 링크는 quiry.me 로 보낸다 */}
      <SiteFooter L="ko" line={false} base="https://quiry.me" switchTo />
      {LD.map((d) => <JsonLd key={d["@type"]} data={d} />)}
    </div>
  );
}
