import type { Metadata } from "next";
import MobileError from "../MobileError";
import { t } from "@/lib/i18n";

// 설치 때 미리 저장되는 정적 화면이라 언어를 읽지 않는다(한국어 고정)
export const metadata: Metadata = { title: t("ko", "error.mobile.offline.title").replace(/\n/g, " ") };

// 서비스 워커가 오프라인 탐색 때 보여 주는 화면(설치 때 미리 저장한다)
export default function OfflinePage() {
  return <MobileError kind="offline" />;
}
