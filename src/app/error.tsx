"use client";
import ErrorScreen from "@/components/error/ErrorScreen";

// 서버 오류: 시안 ErrorServer. 오류 내용은 화면에 쓰지 않는다
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen kind="server" reset={reset} />;
}
