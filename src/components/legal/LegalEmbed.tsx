"use client";

import { useEffect, useRef, useState } from "react";

// term.quiry.me 공개 약관을 본문으로 보인다. 높이는 iframe 이 보내는 postMessage(term-height)로 맞춘다.
export default function LegalEmbed({ origin, src, title }: { origin: string; src: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState<number | null>(null);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== ref.current?.contentWindow) return;
      const d = e.data;
      if (d?.quiry === true && d.type === "term-height" && Number.isFinite(d.h)) setH(Math.ceil(d.h));
    };
    window.addEventListener("message", onMsg);
    // 하이드레이션이 첫 높이 메시지보다 늦으면 놓치므로 수신 준비 뒤 한 번 다시 불러온다
    // ponytail: 이중 로드. term 쪽이 높이 재요청 메시지를 지원하면 그것으로 대체
    const w = ref.current?.contentWindow;
    if (w) w.location.replace(ref.current!.src);
    return () => window.removeEventListener("message", onMsg);
  }, [origin, src]);
  return <iframe ref={ref} src={src} title={title} scrolling="no" style={{ width: "100%", border: 0, background: "transparent", height: h ?? "80vh" }} />;
}
