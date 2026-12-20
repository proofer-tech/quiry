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
    // 마지막 띠: 보이면 스티커가 차례로 튄다(시안 스크립트 8번)
    const timers: number[] = [];
    const band = root.querySelector(".band");
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      band!.querySelectorAll<HTMLElement>(".row .stk").forEach((s, i) => timers.push(window.setTimeout(() => {
        s.animate?.([{ transform: "translateY(0)" }, { transform: "translateY(-20px)" }, { transform: "translateY(0)" }], { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" });
      }, i * 85)));
    }), { threshold: 0.5 });
    if (band) io.observe(band);
    return () => { io.disconnect(); timers.forEach(clearTimeout); root.classList.remove("m-on"); };
  }, []);
  return null;
}
