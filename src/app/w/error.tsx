"use client";
import { useEffect, useState } from "react";
import { pickLocale, type Locale } from "@/lib/i18n";
import WidgetErrorView from "./[ws]/[widget]/WidgetError";

// /w/** 아래 서버 오류: Next 기본 500 대신 위젯 불러오기 실패 화면. 오류 내용은 쓰지 않는다
export default function WidgetServerError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [L, setL] = useState<Locale>("ko");
  useEffect(() => setL(pickLocale(navigator.language)), []);
  return <WidgetErrorView kind="load" L={L} onClose={() => { if (window.parent !== window) window.parent.postMessage({ quiry: true, type: "close" }, "*"); else window.close(); }} onRetry={reset} />;
}
