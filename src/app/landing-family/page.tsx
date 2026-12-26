import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import FamilyLanding from "../FamilyLanding";

// 확인용 임시 경로. quiry.me/ 를 이 화면으로 돌리는 일은 다른 티켓이 하고, 그때 이 경로를 지운다
export const metadata: Metadata = { title: { absolute: t("ko", "fl.title") }, robots: { index: false, follow: false } };

export default function Page() {
  return <FamilyLanding L="ko" />;
}
