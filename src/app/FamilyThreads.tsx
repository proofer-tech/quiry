"use client";
import { useEffect } from "react";

// 끈 물리. 시안 FamilyLanding.dc.html 의 10번 구역(K .07, C .22, D .8, 반경 80, 힘 .9, 최대 16px)을 따른다.
// 끈 path 를 점들로 나눠 포인터가 다가오면 밀었다가 출렁이며 돌아오게 하고, 멈추면 원래 d 로 되돌린다.
// 평형은 원래 모양이라 이웃 힘은 변위(p - p0)에만 건다. 힘은 화면 px 로 계산해 늘어난 SVG 에서도 고르다.
// ponytail: 점 상태는 path 마다 따로 둔다. 끈이 수십 개를 넘으면 한 배열로 합친다.
const SEL = "path[data-thread]:not([data-thread=hero-underline]), .fl-ptie path";
const K = 0.07, C = 0.22, D = 0.8, R = 80, F = 0.9, MAX = 16;

type Pt = { x0: number; y0: number; x: number; y: number; vx: number; vy: number };
type Rope = { p: SVGPathElement; svg: SVGSVGElement; P: Pt[]; d0: string; dirty: boolean; seen: boolean };

export default function FamilyThreads() {
  useEffect(() => {
    if (!matchMedia("(hover: hover)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ropes: Rope[] = [];
    let cx = -1e5, cy = -1e5, raf = 0, alive = true, visible = 0;

    const build = () => {
      document.querySelectorAll<SVGPathElement>(SEL).forEach((p) => {
        const svg = p.ownerSVGElement;
        if (!svg || p.dataset.rope) return;
        const L = p.getTotalLength();
        if (!L || L < 30) return;
        const N = Math.max(6, Math.min(40, Math.round(L / 22)));
        const P: Pt[] = [];
        for (let i = 0; i <= N; i++) { const q = p.getPointAtLength((L * i) / N); P.push({ x0: q.x, y0: q.y, x: q.x, y: q.y, vx: 0, vy: 0 }); }
        p.dataset.rope = "1";
        ropes.push({ p, svg, P, d0: p.getAttribute("d") || "", dirty: false, seen: false });
      });
    };

    const step = () => {
      for (const r of ropes) {
        if (!r.seen) continue;
        const m = r.svg.getScreenCTM();
        if (!m) continue;
        const inv = m.inverse();
        const mx = inv.a * cx + inv.c * cy + inv.e, my = inv.b * cx + inv.d * cy + inv.f;
        const sx = Math.abs(m.a) || 1, sy = Math.abs(m.d) || 1;
        const P = r.P;
        let moved = false;
        for (let i = 1; i < P.length - 1; i++) {
          const p = P[i], a = P[i - 1], c = P[i + 1];
          const ox = (p.x - p.x0) * sx, oy = (p.y - p.y0) * sy;
          const nx = (((a.x - a.x0) + (c.x - c.x0)) / 2) * sx, ny = (((a.y - a.y0) + (c.y - c.y0)) / 2) * sy;
          let ax = -ox * K + (nx - ox) * C, ay = -oy * K + (ny - oy) * C;
          const dx = (p.x - mx) * sx, dy = (p.y - my) * sy, d = Math.hypot(dx, dy);
          if (d < R && d > 0.1) { const f = (1 - d / R) ** 2 * F; ax += (dx / d) * f; ay += (dy / d) * f; }
          p.vx = (p.vx + ax) * D; p.vy = (p.vy + ay) * D;
          let nox = ox + p.vx, noy = oy + p.vy;
          const h = Math.hypot(nox, noy);
          if (h > MAX) { nox *= MAX / h; noy *= MAX / h; p.vx *= 0.5; p.vy *= 0.5; }
          p.x = p.x0 + nox / sx; p.y = p.y0 + noy / sy;
          if (Math.abs(p.vx) + Math.abs(p.vy) > 0.02 || Math.abs(nox) + Math.abs(noy) > 0.1) moved = true;
        }
        if (!moved) { if (r.dirty) { r.dirty = false; r.p.setAttribute("d", r.d0); } continue; }
        r.dirty = true;
        let d = `M${P[0].x.toFixed(1)} ${P[0].y.toFixed(1)}`;
        for (let i = 0; i < P.length - 1; i++) {
          const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
          d += ` C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
        }
        r.p.setAttribute("d", d);
      }
      raf = visible ? requestAnimationFrame(step) : 0;
    };

    // 화면에 보이는 끈이 하나라도 있을 때만 rAF 가 돈다
    const io = new IntersectionObserver((es) => {
      for (const e of es) {
        const r = ropes.find((x) => x.svg === e.target);
        if (!r) continue;
        const was = ropes.filter((x) => x.svg === e.target);
        was.forEach((x) => { if (x.seen !== e.isIntersecting) { x.seen = e.isIntersecting; visible += e.isIntersecting ? 1 : -1; } });
      }
      if (visible > 0 && !raf && alive) raf = requestAnimationFrame(step);
    }, { rootMargin: "50px" });

    const onMove = (e: PointerEvent) => { cx = e.clientX; cy = e.clientY; };
    const onLeave = () => { cx = cy = -1e5; };
    const start = () => {
      if (!alive) return;
      build();
      new Set(ropes.map((r) => r.svg)).forEach((s) => io.observe(s));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    const ready = document.fonts ? document.fonts.ready : Promise.resolve();
    ready.then(() => setTimeout(start, 80));

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      for (const r of ropes) { r.p.setAttribute("d", r.d0); delete r.p.dataset.rope; }
    };
  }, []);
  return null;
}
