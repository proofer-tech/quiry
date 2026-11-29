"use client";
import { useEffect, useState } from "react";
import MobileError from "./MobileError";

// /c 아래 예기치 않은 오류: 오프라인이면 MobileErrorOffline, 아니면 웹 오류 문구
export default function CError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [off, setOff] = useState(false);
  useEffect(() => setOff(!navigator.onLine), []);
  return <MobileError kind={off ? "offline" : "server"} reset={reset} />;
}
