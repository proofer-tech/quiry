"use client";
import { useEffect } from "react";

// 큰 글자 띠: 가운데 줄만 진하게, 마지막 줄은 청록이 채워진다(form 랜딩 .moments 와 같은 동작).
// 움직임 줄이기면 m-on 을 붙이지 않아 처음부터 끝난 모습이다.
export default function MotionBand() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.querySelector<HTMLElement>(".ct.ty");
    if (!root) return;
    root.classList.add("m-on");
    const mid = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("on", e.isIntersecting)), { rootMargin: "-38% 0px -38% 0px" });
    root.querySelectorAll(".moments li").forEach((el) => mid.observe(el));
    const fin = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("on"); fin.disconnect(); } }), { threshold: 0.9 });
    root.querySelectorAll(".moments .fin").forEach((el) => fin.observe(el));
    return () => { mid.disconnect(); fin.disconnect(); root.classList.remove("m-on"); };
  }, []);
  return null;
}
