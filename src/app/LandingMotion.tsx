"use client";

import { useEffect } from "react";
import { copyText } from "@/hooks/useCopy";

// 랜딩 인터랙션과 모션. 기준 코드는 시안 Landing 보드 스크립트(componentDidMount)이고 설명은 LandingMotion 보드.
// 라이브러리 없이 Web Animations API, IntersectionObserver, requestAnimationFrame 만 쓴다.
// 숨김 상태는 루트에 m-on 을 붙인 뒤에만 걸린다. prefers-reduced-motion 이면 m-on 없이 완성 상태로 둔다.
const EASE = "cubic-bezier(.2,.8,.2,1)";
const SNIPPET = '<script src="https://quiry.me/w.js" data-workspace="my-team" data-widget="my-site" async></' + "script>";

export default function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".lp");
    if (!root) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const touch = matchMedia("(hover: none)").matches;
    const offs: (() => void)[] = [];
    const on = (t: EventTarget, ev: string, fn: EventListener, o?: AddEventListenerOptions) => { t.addEventListener(ev, fn, o); offs.push(() => t.removeEventListener(ev, fn, o)); };
    const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q);
    const $$ = <T extends HTMLElement>(q: string) => Array.from(root.querySelectorAll<T>(q));
    const anim = (el: Element | null | undefined, kf: Keyframe[], o: KeyframeAnimationOptions) => (el && !reduce ? el.animate(kf, o) : null);
    const rot = (el: Element) => getComputedStyle(el).getPropertyValue("--r").trim() || "0deg";
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => { timers.push(setTimeout(fn, ms)); };

    /* 설치: 코드 복사(성공 상태) + 로고 버튼 배지 팝, 테마 색 미리보기 */
    const copy = $<HTMLButtonElement>(".code .copy");
    const badge = $(".la.pin .b");
    let ct: ReturnType<typeof setTimeout> | undefined;
    if (copy) on(copy, "click", () => {
      void copyText(SNIPPET);
      copy.textContent = copy.dataset.done ?? "";
      copy.classList.add("done");
      anim(badge, [{ transform: "scale(0)" }, { transform: "scale(1.35)", offset: .6 }, { transform: "scale(.92)", offset: .8 }, { transform: "scale(1)" }], { duration: 520, easing: "ease-out" });
      clearTimeout(ct);
      ct = setTimeout(() => { copy.textContent = copy.dataset.copy ?? ""; copy.classList.remove("done"); }, 1600);
    });
    offs.push(() => clearTimeout(ct));
    const site = $(".site");
    const themes = $$(".themes .la.sm");
    themes.forEach((el) => {
      const pick = () => { themes.forEach((x) => x.classList.toggle("sel", x === el)); site?.style.setProperty("--th-sel", el.style.getPropertyValue("--th")); };
      on(el, "mouseenter", pick); on(el, "click", pick);
    });

    if (reduce) return () => offs.forEach((f) => f());
    root.classList.add("m-on");

    /* 히어로 진입: 스티커 스태거 팝 -> 제목 마스크 리빌 -> 설명과 버튼 페이드 업 */
    $$(".hero .deco .stk, .hero .deco .bub").forEach((el, i) => {
      const r = rot(el);
      anim(el, [
        { transform: `rotate(${r}) scale(0)`, opacity: 0 },
        { transform: `rotate(${r}) scale(1.12)`, opacity: 1, offset: .55 },
        { transform: `rotate(${r}) scale(.96)`, offset: .8 },
        { transform: `rotate(${r}) scale(1)`, opacity: 1 },
      ], { duration: 640, delay: 80 + i * 70, easing: EASE, fill: "backwards" });
    });
    $$(".hero h1 .li").forEach((el, i) => anim(el, [{ transform: "translateY(105%)" }, { transform: "none" }], { duration: 760, delay: 140 + i * 120, easing: EASE, fill: "backwards" }));
    $$(".hero .lead, .hero .cta").forEach((el, i) => anim(el, [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: 420 + i * 90, easing: EASE, fill: "backwards" }));

    /* 동물 스티커: 무작위로 살짝 튐(스프링 착지). 호버 들림은 CSS */
    const hopping = new WeakSet<Element>();
    const hop = (el: Element | null | undefined, h?: number) => {
      if (!el || hopping.has(el)) return;
      hopping.add(el);
      const r = rot(el), y = h ?? 10 + Math.random() * 6;
      const a = anim(el, [
        { transform: `rotate(${r}) translateY(0) scale(1,1)` },
        { transform: `rotate(${r}) translateY(2px) scale(1.06,.92)`, offset: .12 },
        { transform: `rotate(${r}) translateY(-${y}px) scale(.96,1.05)`, offset: .42 },
        { transform: `rotate(${r}) translateY(0) scale(1.07,.9)`, offset: .7 },
        { transform: `rotate(${r}) translateY(-3px) scale(.99,1.01)`, offset: .85 },
        { transform: `rotate(${r}) translateY(0) scale(1,1)` },
      ], { duration: 720, easing: "linear" });
      if (a) a.onfinish = () => hopping.delete(el); else hopping.delete(el);
    };
    const visible = (el: Element) => { const b = el.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight && b.width > 0; };
    let last: Element | null = null;
    let ht: ReturnType<typeof setTimeout>;
    const tick = () => {
      const list = $$(".stk").filter((el) => visible(el) && el !== last && !el.matches(":hover"));
      if (list.length) { last = list[Math.floor(Math.random() * list.length)]; hop(last); }
      ht = setTimeout(tick, 2600 + Math.random() * 2600);
    };
    ht = setTimeout(tick, 1800);
    offs.push(() => clearTimeout(ht));
    $$(".stk").forEach((el) => on(el, "click", () => hop(el, 18)));

    /* 스크롤 등장 */
    const once = (els: HTMLElement[], fn: (el: HTMLElement) => void, threshold = .3) => {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { fn(e.target as HTMLElement); io.unobserve(e.target); } }), { threshold });
      els.forEach((el) => io.observe(el));
      offs.push(() => io.disconnect());
    };
    once($$(".scene"), (sc) => {
      sc.classList.add("in");
      later(() => hop(sc.querySelector(".pic .stk"), 16), 650);
      anim(sc.querySelector(".when"), [{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }], { duration: 420, delay: 500, easing: "ease-out" });
      const mail = sc.querySelector(".w2");
      if (mail) {
        anim(mail, [{ transform: "translateY(-90px)", opacity: 0 }, { transform: "translateY(8px)", opacity: 1, offset: .7 }, { transform: "none", opacity: 1 }], { duration: 760, delay: 380, easing: EASE, fill: "backwards" });
        anim(sc.querySelector(".smscard"), [{ transform: "translateY(40px) scale(.9)", opacity: 0 }, { transform: "translateY(-6px) scale(1.02)", opacity: 1, offset: .7 }, { transform: "none", opacity: 1 }], { duration: 640, delay: 820, easing: EASE, fill: "backwards" });
        anim(sc.querySelector(".mailbadge"), [{ transform: "scale(0)" }, { transform: "scale(1.2)", offset: .6 }, { transform: "scale(1)" }], { duration: 480, delay: 1080, easing: "ease-out", fill: "backwards" });
      }
      // 장면 3: 위젯 화면의 새 답변 점은 이미지 안이라 그림판에 작은 맥박만 준다
      const w3 = sc.querySelector(".w3");
      if (w3) anim(w3, [{ filter: "brightness(1)" }, { filter: "brightness(1.06)", offset: .5 }, { filter: "brightness(1)" }], { duration: 700, delay: 900, easing: "ease-out" });
    }, .35);
    const mio = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("on", e.isIntersecting)), { rootMargin: "-38% 0px -38% 0px" });
    $$(".moments li").forEach((el) => mio.observe(el));
    offs.push(() => mio.disconnect());
    once($$(".moments .end"), (el) => { el.classList.add("on"); $$(".moments .stk").forEach((s, i) => later(() => hop(s, 18), 500 + i * 160)); }, .9);
    once($$(".ai .talk"), (talk) => {
      const q = talk.querySelector<HTMLElement>(".q"), dots = talk.querySelector<HTMLElement>(".typing");
      const rest = Array.from(talk.querySelectorAll<HTMLElement>(".a, .draft"));
      q?.classList.add("show");
      later(() => { if (dots) { dots.style.display = "flex"; dots.classList.add("show"); } }, 450);
      later(() => { if (dots) dots.style.display = "none"; rest.forEach((el, i) => later(() => el.classList.add("show"), i * 380)); }, 1500);
    }, .4);
    once($$(".band"), (band) => {
      Array.from(band.querySelectorAll(".row .stk")).forEach((s, i) => later(() => hop(s, 20), i * 85));
      // 오른쪽 아래 실제 런처에 파란 고리를 두 번 퍼뜨린다(런처는 섀도 DOM 안에 있다)
      const btn = Array.from(document.body.children).map((h) => h.shadowRoot?.querySelector("button")).find(Boolean);
      anim(btn, [{ boxShadow: "0 0 0 0 rgba(52,79,224,.55)" }, { boxShadow: "0 0 0 22px rgba(52,79,224,0)" }], { duration: 1200, iterations: 2, easing: EASE });
    }, .5);

    /* 파란 실: 1440 이상에서만. 스크롤에 맞춰 그어지고, 스크롤 관성과 포인터에 질점-스프링으로 반응한다 */
    const svg = $<HTMLElement>(".lead-thread") as unknown as SVGSVGElement | null;
    const mq = matchMedia("(min-width:1440px)");
    let stopThread = () => {};
    const startThread = () => {
      if (!svg) return () => {};
      const base = svg.querySelector<SVGPathElement>(".base")!, live = svg.querySelector<SVGPathElement>(".live")!;
      const dots = Array.from(svg.querySelectorAll<SVGCircleElement>("circle"));
      const knot = svg.querySelector<SVGPathElement>(".knot")!;
      let knotAnim: Animation | null = null;
      const len = base.getTotalLength(), VW = 1440, VH = svg.viewBox.baseVal.height;
      const N = Math.round(len / 26);
      const P: { x0: number; y0: number; x: number; y: number; vx: number; vy: number }[] = [];
      for (let i = 0; i <= N; i++) { const q = base.getPointAtLength(len * i / N); P.push({ x0: q.x, y0: q.y, x: q.x, y: q.y, vx: 0, vy: 0 }); }
      const dotIdx = dots.map((c) => {
        const cx = +c.getAttribute("cx")!, cy = +c.getAttribute("cy")!;
        let bi = 0, bd = 1e9;
        P.forEach((p, i) => { const d = Math.hypot(p.x0 - cx, p.y0 - cy); if (d < bd) { bd = d; bi = i; } });
        return bi;
      });
      const lit = dots.map(() => false);
      live.style.strokeDasharray = `${len} ${len}`;
      let prog = 0, mx = -9999, my = -9999, drag = -1, sv = 0, lastY = scrollY, lastT = performance.now();
      const t0 = lastT;
      const toSvg = (cx: number, cy: number) => { const b = svg.getBoundingClientRect(); return [(cx - b.left) * VW / b.width, (cy - b.top) * VH / b.height]; };
      const off: (() => void)[] = [];
      const bind = (t: EventTarget, ev: string, fn: EventListener, o?: AddEventListenerOptions) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };
      if (!touch) {
        bind(window, "pointermove", ((e: PointerEvent) => { if (e.pointerType === "touch") return; const q = toSvg(e.clientX, e.clientY); mx = q[0]; my = q[1]; }) as EventListener, { passive: true });
        bind(document.documentElement, "pointerleave", () => { mx = my = -9999; });
        bind(root, "pointerdown", ((e: PointerEvent) => {
          const q = toSvg(e.clientX, e.clientY); let bi = -1, bd = 22;
          for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i].x - q[0], P[i].y - q[1]); if (d < bd) { bd = d; bi = i; } }
          if (bi >= 0 && bi / N <= prog) { drag = bi; root.style.cursor = "grabbing"; e.preventDefault(); }
        }) as EventListener);
        bind(window, "pointerup", () => { drag = -1; root.style.cursor = ""; });
      }
      bind(window, "scroll", () => { const n = performance.now(), y = scrollY; sv = sv * .6 + ((y - lastY) / Math.max(8, n - lastT)) * .4 * 16; lastY = y; lastT = n; }, { passive: true });
      const K = .045, C = .32, D = .80, R = 90, F = .8;
      let raf = 0;
      const step = () => {
        raf = requestAnimationFrame(step);
        const b = svg.getBoundingClientRect();
        if (b.bottom < 0 || b.top > innerHeight) { lastT = performance.now(); return; } // 실이 화면 밖이면 계산을 멈춘다
        const now = performance.now();
        const headY = ((innerHeight || 900) * .72 - b.top) * VH / b.height;
        let ti = 0; for (let i = 0; i < P.length; i++) { if (P[i].y0 <= headY) ti = i; }
        const target = reduce ? 1 : Math.max(ti / N, Math.min(1, (now - t0) / 900) * (12 / N + 0.035));
        prog += (Math.max(prog, target) - prog) * .08;
        const amb = Math.sin(now / 1400);
        sv *= .9;
        for (let i = 1; i < P.length - 1; i++) {
          const p = P[i], a = P[i - 1], c = P[i + 1];
          let ax = (p.x0 - p.x) * K + ((a.x + c.x) / 2 - p.x) * C;
          let ay = (p.y0 - p.y) * K + ((a.y + c.y) / 2 - p.y) * C;
          const dx = p.x - mx, dy = p.y - my, d = Math.hypot(dx, dy);
          if (d < R && d > .1 && drag < 0) { const f = (1 - d / R) * F; ax += dx / d * f; ay += dy / d * f; }
          ax += sv * .02 * Math.sin(i * .35); ay += -sv * .008;
          ax += amb * .004 * Math.sin(i * .7 + now / 900);
          p.vx = (p.vx + ax) * D; p.vy = (p.vy + ay) * D; p.x += p.vx; p.y += p.vy;
        }
        if (drag > 0 && drag < P.length - 1) {
          const g = P[drag]; const ox = Math.max(-90, Math.min(90, mx - g.x0)), oy = Math.max(-90, Math.min(90, my - g.y0));
          for (let i = Math.max(1, drag - 6); i <= Math.min(P.length - 2, drag + 6); i++) { const w = Math.exp(-Math.pow(i - drag, 2) / 8); P[i].x += (P[i].x0 + ox * w - P[i].x) * .35; P[i].y += (P[i].y0 + oy * w - P[i].y) * .35; P[i].vx *= .5; P[i].vy *= .5; }
        }
        let d = `M${P[0].x.toFixed(1)} ${P[0].y.toFixed(1)}`;
        for (let i = 0; i < P.length - 1; i++) {
          const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
          d += ` C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
        }
        live.setAttribute("d", d);
        live.style.strokeDashoffset = (len * (1 - prog)).toFixed(1);
        if (prog > .995 && !knotAnim) { knotAnim = anim(knot, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 700, easing: EASE, fill: "forwards" }); }
        dots.forEach((c, k) => {
          const p = P[dotIdx[k]], litNow = dotIdx[k] / N <= prog;
          c.setAttribute("cx", p.x.toFixed(1)); c.setAttribute("cy", p.y.toFixed(1)); c.style.opacity = litNow ? "1" : "0";
          if (litNow && !lit[k]) { lit[k] = true; c.classList.add("lit"); later(() => c.classList.remove("lit"), 320); }
        });
      };
      raf = requestAnimationFrame(step);
      return () => { cancelAnimationFrame(raf); knotAnim?.cancel(); knot.style.strokeDashoffset = ""; off.forEach((f) => f()); root.style.cursor = ""; };
    };
    /* 1439 이하 푸른선. 960 이하는 장면 영역 왼쪽 여백을 따라 내려와 장면 2와 3 사이에서 리본으로 묶이고 끝난다.
       961~1439는 기존 곡선이 닿는 장면 3 그림 위쪽 끝에서 그림 뒤로 내려와 그림 아래에서 리본으로 묶이고 끝난다 */
    {
      const scenes = $<HTMLElement>(".scenes"), sc3 = $$(".scenes .scene")[2];
      const mm = matchMedia("(max-width:1439px)"), narrow = matchMedia("(max-width:960px)");
      if (scenes && sc3) {
        const NS = "http://www.w3.org/2000/svg";
        const el = document.createElementNS(NS, "svg");
        el.setAttribute("class", "m-thread"); el.setAttribute("aria-hidden", "true");
        const mk = (c: string) => { const q = document.createElementNS(NS, "path"); q.setAttribute("class", c); q.setAttribute("pathLength", "1"); el.appendChild(q); return q; };
        const rope = mk("rope"), bow = mk("bow");
        scenes.prepend(el);
        let H = 0, y0 = 0, bowOn = false, bowAnim: Animation | null = null;
        const build = () => {
          const gap = parseFloat(getComputedStyle(sc3).marginTop) || 72, wide = !narrow.matches;
          const bottom = sc3.offsetTop + sc3.offsetHeight;
          H = wide ? bottom + 56 : sc3.offsetTop - gap * .5; // 매듭 중심 높이: 넓으면 장면 3 아래, 좁으면 장면 2와 3 사이 빈틈의 한가운데
          const W = scenes.clientWidth + (wide ? 0 : 48), cx = wide ? scenes.clientWidth * 880 / 1200 : W / 2, L = Math.min(56, W / 6);
          y0 = wide ? sc3.offsetTop : 0;
          el.style.left = wide ? "0" : "";
          el.setAttribute("width", String(W)); el.setAttribute("height", String(H + 40));
          rope.setAttribute("d", wide ? `M${cx} ${y0} V${H}` : `M12 0 V${H - 80} C12 ${H - 30} ${cx - L * 1.6} ${H} ${cx} ${H}`);
          bow.setAttribute("d", `M${cx} ${H} C${cx - L * 1.4} ${H - 30} ${cx - L * 1.4} ${H + 30} ${cx} ${H} C${cx + L * 1.4} ${H - 30} ${cx + L * 1.4} ${H + 30} ${cx} ${H} M${cx} ${H} C${cx - 6} ${H + 14} ${cx - L * .5} ${H + 22} ${cx - L * .7} ${H + 26} M${cx} ${H} C${cx + 6} ${H + 14} ${cx + L * .5} ${H + 22} ${cx + L * .7} ${H + 26}`);
        };
        const draw = () => {
          if (!mm.matches) return;
          const top = scenes.getBoundingClientRect().top;
          const p = reduce ? 1 : Math.max(0, Math.min(1, ((innerHeight || 800) * .72 - top - y0) / (H - y0)));
          rope.style.strokeDashoffset = String(1 - p);
          if (p >= 1 && !bowOn) { bowOn = true; bowAnim = anim(bow, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 700, easing: EASE, fill: "backwards" }); }
          if (bowOn) bow.style.strokeDashoffset = "0";
        };
        const all = () => { build(); draw(); };
        bow.style.strokeDashoffset = reduce ? "0" : "1";
        all();
        on(window, "scroll", draw, { passive: true }); on(window, "resize", all); on(mm, "change", all);
        offs.push(() => { bowAnim?.cancel(); el.remove(); });
      }
    }
    const sync = () => { stopThread(); stopThread = mq.matches ? startThread() : () => {}; };
    sync();
    on(mq, "change", sync);

    return () => { stopThread(); offs.forEach((f) => f()); timers.forEach(clearTimeout); root.classList.remove("m-on"); };
  }, []);
  return null;
}
