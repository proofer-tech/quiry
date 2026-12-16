"use client";
import SiteWidget from "@/components/embed/SiteWidget";
import ErrorScreen from "@/components/error/ErrorScreen";

// 루트 레이아웃까지 실패했을 때도 같은 화면
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="ko"><body style={{ margin: 0 }}><ErrorScreen kind="server" reset={reset} /><SiteWidget /></body></html>;
}
