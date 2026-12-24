import type { Metadata } from "next";
import { headers } from "next/headers";
import { CHAT_HOST } from "@/lib/base-url";
import { t } from "@/lib/i18n";
import LandingPage, { meta } from "./LandingPage";
import FamilyLanding from "./FamilyLanding";

export const dynamic = "force-dynamic";

const isChat = async () => CHAT_HOST.test((await headers()).get("host") ?? "");

// chat 호스트는 문의 랜딩, 그 밖의 quiry.me 는 로그인 여부와 무관하게 FamilyLanding. 로그인 뒤 패밀리 포털은 /console 에서 그린다
export async function generateMetadata(): Promise<Metadata> {
  return (await isChat()) ? meta("ko") : { title: t("ko", "fl.title") };
}

export default async function Page() {
  if (await isChat()) return <LandingPage L="ko" />;
  return <FamilyLanding L="ko" />;
}
