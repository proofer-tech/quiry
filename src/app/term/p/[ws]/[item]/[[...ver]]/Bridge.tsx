"use client";
import { useEffect } from "react";

// 임베드 화면이 부모(loader/term.js)에 보내는 메시지: inline 은 본문 높이, modal 과 layer 는 닫기
export const msg = (m: { type: "term-height"; h: number } | { type: "term-close" }) => ({ quiry: true, ...m });

export function HeightBridge() {
  useEffect(() => {
    const send = () => window.parent.postMessage(msg({ type: "term-height", h: Math.ceil(document.documentElement.getBoundingClientRect().height) }), "*");
    send();
    const ro = new ResizeObserver(send);
    ro.observe(document.documentElement);
    return () => ro.disconnect();
  }, []);
  return null;
}

export function CloseButton({ label }: { label: string }) {
  return (
    <button type="button" className="x" aria-label={label} onClick={() => window.parent.postMessage(msg({ type: "term-close" }), "*")}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
    </button>
  );
}
