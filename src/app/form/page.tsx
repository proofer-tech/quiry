import type { Metadata } from "next";
import FamilySection from "@/components/FamilySection";
import SiteFooter from "@/components/SiteFooter";
import { OG_IMAGE_FORM, shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import FormLandingTabs from "./FormLandingTabs";
import { FORM_LANDING_HTML } from "./landing-html";
import "./landing.css";

const TITLE = "설문 폼 만들기, 응답이 쌓이는 설문 CRM - quiry 폼";
const DESC = "설문조사 폼에 견적 요청이 들어온 그 자리에서 답장하세요. 답한 고객과의 대화가 받은 문의에 바로 열려요. 답변은 표로 모으고 CSV로 내려받아요. 설문 하나는 무료예요.";
const URL = "https://form.quiry.me";

export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  alternates: { canonical: URL },
  robots: { index: true, follow: true },
  ...shareMeta("ko", TITLE, DESC, URL, OG_IMAGE_FORM),
};

// form.quiry.me / : 시안 FormLanding. 움직임은 FormLandingTabs 가 붙인다(움직임 줄이기면 끝난 모습).
export default function FormLanding() {
  return (
    <div className="fl" lang="ko">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div dangerouslySetInnerHTML={{ __html: FORM_LANDING_HTML }} />
      <FamilySection current="form" />
      <SiteFooter L="ko" links={[{ href: "/tally", label: "Tally에서 옮기기" }, { href: "https://link.quiry.me", label: "URL 단축" }]} />
      <FormLandingTabs />
    </div>
  );
}
