"use client";
import { useEffect } from "react";

// 고객 앱 서비스 워커: scope /c/ 로만 등록한다(운영자용 /quiry-sw.js 는 scope / 라 서로 겹치지 않는다)
export default function SwRegister() {
  useEffect(() => { navigator.serviceWorker?.register("/c/sw.js", { scope: "/c/" }).catch(() => {}); }, []);
  return null;
}
