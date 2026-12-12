import type { Metadata } from "next";
import { headers } from "next/headers";
import { CHAT_HOST } from "@/lib/base-url";
import { currentUser } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import LandingPage, { meta } from "./LandingPage";
import FamilyLanding from "./FamilyLanding";
import FamilyPortal from "./family/page";

export const dynamic = "force-dynamic";

const isChat = async () => CHAT_HOST.test((await headers()).get("host") ?? "");

// chat 호스트는 문의 랜딩, 그 밖의 quiry.me 는 로그인 전 FamilyLanding, 로그인 뒤 FamilyPortal
export async function generateMetadata(): Promise<Metadata> {
  return (await isChat()) ? meta("ko") : { title: t("ko", "fl.title") };
}

export default async function Page() {
  if (await isChat()) return <LandingPage L="ko" />;
  return (await currentUser()) ? <FamilyPortal /> : <FamilyLanding L="ko" />;
}
