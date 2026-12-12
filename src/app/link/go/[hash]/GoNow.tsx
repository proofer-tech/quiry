"use client";
import { useEffect } from "react";

// wait(기본 3초, '바로' 링크는 0) 뒤 자동 이동(시안 LinkFlow: 200 응답 뒤 자바스크립트로 이동). 자바스크립트가 꺼져 있으면 meta refresh 가 4초에 보낸다
export default function GoNow({ url, label, wait }: { url: string; label: string; wait: number }) {
  useEffect(() => {
    const id = setTimeout(() => location.replace(url), wait);
    return () => clearTimeout(id);
  }, [url, wait]);
  return (
    <a className="lv-go-btn" href={url} rel="noreferrer">
      {label}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
    </a>
  );
}
