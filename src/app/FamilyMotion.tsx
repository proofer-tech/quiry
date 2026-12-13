"use client";
import { useEffect } from "react";

// 패밀리 랜딩 움직임. 시안 FamilyLandingMotion 보드 스크립트의 값을 따른다. 끈 물리는 다른 티켓 몫이다.
// 숨김(m-on)은 이 스크립트가 붙을 때만 걸리므로 스크립트가 없거나 움직임 줄이기면 정지 상태가 완성본이다.
// 복사, 스위치, 머리 밑줄은 움직임 줄이기에서도 동작한다.
const EASE = "cubic-bezier(.2,.8,.2,1)";

export default function FamilyMotion() {
  useEffect(() => {
    const roots = Array.from(document.querySelectorAll<HTMLElement>(".flp, .flb"));
    if (!roots.length) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const off: (() => void)[] = [];
    const on = (t: EventTarget, ev: string, fn: EventListener, o?: AddEventListenerOptions) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };
    const $$ = <E extends Element = HTMLElement>(q: string, b: ParentNode = document) => Array.from(b.querySelectorAll<E>(q));
    const anim = (el: Element | null, kf: Keyframe[], o: KeyframeAnimationOptions) => (el && !reduce ? el.animate(kf, o) : null);

    /* 복사: 문구를 복사됨으로 바꾸고 1.6초 뒤 되돌린다 */
    $$<HTMLButtonElement>(".code .copy").forEach((b) => {
      const label = b.textContent ?? "";
      let timer: ReturnType<typeof setTimeout>;
      on(b, "click", () => {
        const ln = b.closest(".code")?.querySelector(".ln");
        navigator.clipboard?.writeText(ln?.textContent?.trim() ?? "").catch(() => {});
        b.textContent = b.dataset.done ?? label; b.classList.add("done");
        clearTimeout(timer);
        timer = setTimeout(() => { b.textContent = label; b.classList.remove("done"); }, 1600);
      });
      off.push(() => clearTimeout(timer));
    });
    /* 스위치: 눌러 켜고 끈다(고객은 잠김) */
    $$(".fl-tog .r").forEach((r) => {
      const sw = r.querySelector(".sw"); if (!sw || sw.classList.contains("lock")) return;
      r.style.cursor = "pointer";
      on(r, "click", () => { sw.classList.toggle("on"); anim(sw, [{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" }); });
    });
    /* 앱 카드에 올리면 그 카드로 닿는 끈만 남긴다. data-app 으로 묶는다 */
    $$(".fl-apps").forEach((apps) => {
      $$(".fl-apps4 .fl-card", apps).forEach((card, i) => {
        const app = ["inbox", "form", "link", "send"][i];
        const mine = () => $$("path[data-app]", apps).filter((p) => p.getAttribute("data-app") === app);
        const enter = () => { apps.classList.add("focus"); mine().forEach((p) => p.classList.add("hl")); };
        const leave = () => { apps.classList.remove("focus"); $$(".hl", apps).forEach((p) => p.classList.remove("hl")); };
        on(card, "mouseenter", enter); on(card, "mouseleave", leave); on(card, "focusin", enter); on(card, "focusout", leave);
      });
    });
    /* 머리: 스크롤하면 그림자, 지금 구역 메뉴에 밑줄 */
    const hd = document.querySelector(".flp .hd"), navs = $$<HTMLAnchorElement>(".flp .hd nav a");
    const spy = () => {
      hd?.classList.toggle("scrolled", scrollY > 40);
      let cur: Element | null = null;
      navs.forEach((a) => { const t = document.querySelector(a.getAttribute("href") ?? "#x"); if (t && t.getBoundingClientRect().top < innerHeight * 0.35) cur = a; });
      navs.forEach((a) => a.classList.toggle("on", a === cur));
    };
    if (hd) { on(window, "scroll", spy, { passive: true }); spy(); }

    /* 히어로 끈 시작점을 제목 밑줄 끝에 붙인다. 글꼴과 폭에 따라 밑줄 길이가 바뀌므로 고정 좌표 대신 잰다 */
    const fitHeroTie = () => {
      const tie = document.querySelector<SVGPathElement>(".fl-htie path"), ul = document.querySelector<SVGPathElement>(".hl-thread path");
      const svg = tie?.ownerSVGElement;
      if (!tie || !ul || !svg || getComputedStyle(svg).display === "none") return;
      let q: DOMPoint; try { q = ul.getPointAtLength(ul.getTotalLength()); } catch { return; }
      const m = ul.getScreenCTM(), sm = svg.getScreenCTM();
      if (!m || !sm) return;
      const X = m.a * q.x + m.c * q.y + m.e, Y = m.b * q.x + m.d * q.y + m.f, inv = sm.inverse();
      const sx = inv.a * X + inv.c * Y + inv.e, sy = inv.b * X + inv.d * Y + inv.f;
      const dx = sx - 1159, dy = sy - 325, f = (n: number) => n.toFixed(1);
      tie.setAttribute("d", `M${f(sx)} ${f(sy)} C${f(1300 + dx)} ${f(335 + dy)} ${f(1340 + dx)} ${f(500 + dy)} ${f(1230 + dx / 2)} ${f(590 + dy / 2)} S1000 640 990 708`);
    };
    fitHeroTie();
    let fitT: ReturnType<typeof setTimeout>;
    on(window, "resize", () => { clearTimeout(fitT); fitT = setTimeout(fitHeroTie, 120); }, { passive: true });
    document.fonts?.ready.then(fitHeroTie);
    const fitT2 = reduce ? 0 : window.setTimeout(fitHeroTie, 1250); /* 제목이 올라온 뒤, 끈을 그리기 전 */
    off.push(() => { clearTimeout(fitT); clearTimeout(fitT2); });

    if (!reduce) {
      const draw = (paths: SVGPathElement[], delay: number, dur: number, stagger = 0) => paths.forEach((p, i) => {
        p.setAttribute("pathLength", "1"); p.style.strokeDasharray = "1 1";
        const a = anim(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay: delay + i * stagger, easing: EASE, fill: "backwards" });
        if (a) a.onfinish = () => { p.style.strokeDasharray = ""; }; else p.style.strokeDasharray = "";
      });
      /* 매듭은 제자리에서 커진다: 기준점을 요소에 먼저 둔다 */
      const pop = (els: SVGElement[], delay: number, stagger = 0) => els.forEach((el, i) => {
        el.style.transformBox = "fill-box"; el.style.transformOrigin = "center";
        anim(el, [{ transform: "scale(0)" }, { transform: "scale(1.5)", offset: 0.6 }, { transform: "scale(1)" }], { duration: 420, delay: delay + i * stagger, easing: EASE, fill: "backwards" });
      });
      const play = (sec: HTMLElement) => {
        sec.classList.add("in");
        draw($$<SVGPathElement>("svg path[data-thread]", sec), 300, 800, 70);
        pop($$<SVGCircleElement>("svg circle", sec), 1200, 40);
      };
      const first = document.querySelector<HTMLElement>(".flp .hero");
      if (first) {
        /* 밑줄은 선 굵기가 고정이라 점선 그리기를 쓰면 점선이 된다. 왼쪽부터 잘라 연다 */
        $$(".hl-thread", first).forEach((el) => anim(el, [{ clipPath: "inset(-50% 100% -50% 0)" }, { clipPath: "inset(-50% 0 -50% 0)" }], { duration: 700, delay: 700, easing: EASE, fill: "backwards" }));
        draw($$<SVGPathElement>(".fl-htie path, .fl-hub svg.ties path", first), 1300, 900, 90);
        pop($$<SVGCircleElement>(".fl-htie circle, .fl-hub svg.ties circle", first), 2000, 50);
      }
      const secs = $$(".flp .sec, .flp .moments, .flb .sec, .flb .band");
      secs.forEach((s) => { if (s.id !== "hero") s.setAttribute("data-rv", ""); });
      roots.forEach((r) => r.classList.add("m-on"));
      off.push(() => { roots.forEach((r) => r.classList.remove("m-on")); secs.forEach((s) => s.removeAttribute("data-rv")); });
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { play(e.target as HTMLElement); io.unobserve(e.target); } }), { threshold: 0.15 });
      secs.forEach((s) => io.observe(s)); off.push(() => io.disconnect());
    }
    return () => off.forEach((f) => f());
  }, []);
  return null;
}
