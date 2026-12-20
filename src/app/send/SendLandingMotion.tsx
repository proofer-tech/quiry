"use client";

import { useEffect } from "react";

// send 랜딩 움직임 껍데기. 기준 코드는 시안 SendLanding 보드 스크립트이고 섹션을 채우는 티켓이 이 안에 더한다.
// 움직임 줄이기 설정이면 m-on 을 붙이지 않아 처음부터 끝난 모습으로 둔다.
export default function SendLandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".ll");
    if (!root) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.classList.add("m-on");
    return () => root.classList.remove("m-on");
  }, []);
  return null;
}
