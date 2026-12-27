import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/console-auth";
import { JsonLd } from "@/components/JsonLd";
import FamilySection from "@/components/FamilySection";
import SiteFooter from "@/components/SiteFooter";
import { shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import SendLandingMotion from "./SendLandingMotion";
import { SEND_LANDING_HTML } from "./landing-html";
import "./landing.css";

export const dynamic = "force-dynamic";

const TITLE = "고객 기록에서 받는 사람을 골라 메일 보내기 - quiry 발송";
const DESC = "고객 기록에서 받는 사람을 골라 메일을 보내요. 열람과 클릭을 보고, 답장은 받은 문의로 들어와요.";
// send.quiry.me 공유 미리보기 1200x630. public/og-send.png 를 바꾸면 v 값을 올린다.
const OG_IMAGE_SEND = { url: "https://send.quiry.me/og-send.png?v=20261220", width: 1200, height: 630 };
const URL = "https://send.quiry.me/";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: URL, languages: { ko: URL, en: URL + "en", "x-default": URL } },
  robots: { index: true, follow: true },
  ...shareMeta("ko", TITLE, DESC, URL, OG_IMAGE_SEND),
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.NAVER_SITE_VERIFICATION ? { other: { "naver-site-verification": process.env.NAVER_SITE_VERIFICATION } } : {}),
  },
};

// 화면 FAQ 와 같은 문구를 쓰려고 landing-html 의 details 에서 질문과 답을 뽑는다.
const FAQ = [...SEND_LANDING_HTML.matchAll(/<details[^>]*><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map((m) => ({
  "@type": "Question",
  name: m[1],
  acceptedAnswer: { "@type": "Answer", text: m[2] },
}));

const LD = [
  { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "quiry 발송", url: URL, applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "ko", description: DESC },
  { "@context": "https://schema.org", "@type": "Organization", name: "quiry", url: "https://quiry.me/", logo: "https://quiry.me/icon.svg" },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ },
];

// send.quiry.me / : 로그인한 사람은 워크스페이스 입구(/console)로, 아니면 랜딩. 시안 SendLanding.
export default async function SendLanding() {
  if (await currentUser()) redirect("/console");
  return (
    <div className="ll" lang="ko">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: SEND_LANDING_HTML }} />
      <FamilySection current="send" />
      <SiteFooter L="ko" line={false} switchTo />
      <SendLandingMotion />
      {LD.map((d) => <JsonLd key={d["@type"]} data={d} />)}
    </div>
  );
}
