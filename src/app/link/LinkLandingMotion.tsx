"use client";

import { useEffect } from "react";
import { copyText } from "@/hooks/useCopy";
import { linkPrefill } from "@/lib/link-utm";
import { trackEvent } from "@/components/track";

// link 랜딩 '만드는 방법' 탭, 코드 복사, 움직임. form 랜딩(FormLandingTabs)과 같은 문법이고 히어로 데모는 없다.
// 기준 코드는 시안 LinkLanding 보드 스크립트다. 라이브러리 없이 Web Animations API 와 IntersectionObserver 만 쓰고,
// prefers-reduced-motion 이면 m-on 을 붙이지 않아 처음부터 끝난 모습으로 둔다.
const EASE = "cubic-bezier(.2,.8,.2,1)";
export default function LinkLandingMotion({ L = "ko" }: { L?: "ko" | "en" }) {
  const [copy1, copy2] = L === "en" ? ["Copy", "Copied"] : ["복사", "복사됨"];
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".ll");
    if (!root) return;
    // 히어로 입력: 비면 초점만, 형식이 틀리면 빨간 한 줄, 맞으면 콘솔로(로그인 안 했으면 콘솔이 로그인으로 보낸다). 저장은 새 링크 창에서 만들기를 눌러야 한다
    const onSubmit = (e: Event) => {
      const f = e.target as HTMLFormElement;
      if (!f.matches(".shorten")) return;
      e.preventDefault();
      const input = f.querySelector<HTMLInputElement>("input")!, err = root.querySelector<HTMLElement>(".hero .cta .err")!;
      const raw = input.value.trim();
      if (!raw) { err.hidden = true; input.focus(); return; }
      const url = linkPrefill(raw);
      if (!url) {
        err.textContent = L === "en" ? "That address doesn't look right. Enter it like proofer.tech/pricing." : "주소 형식이 맞지 않아요. proofer.tech/pricing 처럼 넣어 주세요.";
        err.hidden = false; input.setAttribute("aria-invalid", "true"); input.focus(); return;
      }
      trackEvent({ name: "link_onboard", step: "landing_input" });
      location.assign(`/console?link_url=${encodeURIComponent(url)}`);
    };
    root.addEventListener("submit", onSubmit);
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      const tab = el.closest<HTMLElement>('.ctabs [role="tab"]');
      if (tab) {
        root.querySelectorAll<HTMLElement>('.ctabs [role="tab"]').forEach((x) => {
          const sel = x === tab;
          x.setAttribute("aria-selected", String(sel));
          x.tabIndex = sel ? 0 : -1;
          const pnl = root.querySelector<HTMLElement>("#" + x.getAttribute("aria-controls"));
          if (pnl) pnl.hidden = !sel;
        });
        return;
      }
      const copy = el.closest<HTMLElement>(".code .copy");
      if (copy) {
        const text = Array.from(copy.closest(".code")!.querySelectorAll(".ln")).map((l) => l.textContent).join("\n");
        void copyText(text);
        copy.textContent = copy2;
        copy.classList.add("done");
        setTimeout(() => { copy.textContent = copy1; copy.classList.remove("done"); }, 1600);
      }
    };
    root.addEventListener("click", onClick);
    const stopMotion = motion(root);
    return () => { root.removeEventListener("click", onClick); root.removeEventListener("submit", onSubmit); stopMotion(); };
  }, [copy1, copy2, L]);
  return null;
}

function motion(root: HTMLElement): () => void {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { root.querySelectorAll(".replay").forEach((b) => b.remove()); return () => {}; }
  const off: (() => void)[] = [], timers: ReturnType<typeof setTimeout>[] = [];
  const on = (t: EventTarget, ev: string, fn: EventListener, o?: AddEventListenerOptions) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };
  const $ = <T extends HTMLElement>(q: string, el: ParentNode = root) => el.querySelector<T>(q);
  const $$ = <T extends HTMLElement>(q: string, el: ParentNode = root) => Array.from(el.querySelectorAll<T>(q));
  const anim = (el: Element | null | undefined, kf: Keyframe[], o: KeyframeAnimationOptions) => (el ? el.animate(kf, o) : null);
  const rot = (el: Element) => getComputedStyle(el).getPropertyValue("--r").trim() || "0deg";
  const later = (fn: () => void, ms: number) => { timers.push(setTimeout(fn, ms)); };
  root.classList.add("m-on");

  /* 1. 히어로 진입: 스티커 팝 -> 제목 줄 마스크 -> 밑줄 -> 매듭 -> 설명과 버튼 */
  $$(".hero .deco > .stk, .hero .deco > .pair").forEach((el, i) => {
    const r = rot(el);
    anim(el, [
      { transform: `rotate(${r}) scale(0)`, opacity: 0 },
      { transform: `rotate(${r}) scale(1.12)`, opacity: 1, offset: .55 },
      { transform: `rotate(${r}) scale(.96)`, offset: .8 },
      { transform: `rotate(${r}) scale(1)`, opacity: 1 },
    ], { duration: 640, delay: 80 + i * 70, easing: EASE, fill: "backwards" });
  });
  $$(".hero h1 .li").forEach((el, i) => anim(el, [{ transform: "translateY(105%)" }, { transform: "none" }], { duration: 760, delay: 140 + i * 120, easing: EASE, fill: "backwards" }));
  anim($(".hero h1 .hl svg"), [{ clipPath: "inset(-20% 100% -20% 0)" }, { clipPath: "inset(-20% 0 -20% 0)" }], { duration: 700, delay: 620, easing: "cubic-bezier(.65,0,.35,1)", fill: "backwards" });
  anim($(".hero h1 .hl b"), [{ transform: "scale(0)" }, { transform: "scale(1.5)", offset: .6 }, { transform: "scale(1)" }], { duration: 420, delay: 1240, easing: "ease-out", fill: "backwards" });
  $$(".hero .lead, .hero .cta").forEach((el, i) => anim(el, [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: 420 + i * 90, easing: EASE, fill: "backwards" }));

  /* 2. 스티커: 무작위로 한 마리씩 튐, 누르면 더 높이 */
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
  let last: Element | null = null, ht: ReturnType<typeof setTimeout>;
  const tick = () => {
    const list = $$(".stk, .pair").filter((el) => !el.matches(".pair .stk") && visible(el) && el !== last && !el.matches(":hover"));
    if (list.length) { last = list[Math.floor(Math.random() * list.length)]; hop(last); }
    ht = setTimeout(tick, 2600 + Math.random() * 2600);
  };
  ht = setTimeout(tick, 1800);
  off.push(() => clearTimeout(ht));
  $$(".stk").forEach((el) => on(el, "click", () => hop(el.closest(".pair") ?? el, 18)));

  const once = (els: Element[], fn: (el: HTMLElement) => void, threshold = .3) => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { fn(e.target as HTMLElement); io.unobserve(e.target); } }), { threshold });
    els.forEach((el) => io.observe(el));
    off.push(() => io.disconnect());
  };

  /* 3. 장면: 좌우 교차로 들어오고 그림 안에서 한 번씩 움직임 */
  once($$(".scene"), (sc) => {
    sc.classList.add("in");
    later(() => hop($(".pic .stk", sc), 16), 650);
    anim($(".when", sc), [{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }], { duration: 420, delay: 500, easing: "ease-out" });
    const rise = (el: Element | null, delay: number, dy = 8, ms = 420) => anim(el, [{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: "none" }], { duration: ms, delay, easing: EASE, fill: "backwards" });
    $$(".pic .fq", sc).forEach((f, i) => rise(f, 520 + i * 110));
    rise($(".pic .fsend", sc), 960);
    $$(".pic .from, .pic .ans, .pic .rep, .pic .hcard li", sc).forEach((p, i) => rise(p, 620 + i * 320, 10, 460));
    const nr = $(".pic tr.new", sc), csv = $(".pic .csv", sc);
    if (nr) {
      rise(nr, 640, -10, 480);
      later(() => { nr.classList.add("flash"); later(() => nr.classList.remove("flash"), 60); }, 1100);
    }
    if (csv) later(() => { csv.classList.add("pulse"); later(() => csv.classList.remove("pulse"), 700); }, 1500);
  }, .35);

  /* 4. 한 가닥 실: 제목 밑줄 끝에서 오른쪽 여백을 따라 장면 셋을 잇고 큰 글자 띠 윗변에서 리본. 스크롤에 맞춰 그어진다 */
  // ponytail: 1280 이상에서만 보인다(CSS). 좁으면 장면이 쌓여 경로가 안 맞아 실 없이 둔다
  const initThread = () => {
    const lead = root.querySelector<SVGSVGElement>(".lead-thread"), lp = lead?.querySelector<SVGPathElement>("path");
    const hl = $(".hero h1 .hl"), sc = $(".scenes"), mo = $(".moments"), bow = root.querySelector<SVGSVGElement>(".bow");
    if (!lead || !lp || !hl || !sc || !mo) return;
    const rel = (el: HTMLElement) => { let x = 0, y = 0, e: HTMLElement | null = el; while (e && e !== root) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent as HTMLElement | null; } return { l: x, r: x + el.offsetWidth, t: y, b: y + el.offsetHeight, w: el.offsetWidth, h: el.offsetHeight }; };
    const W = root.offsetWidth, H = root.offsetHeight, h = rel(hl), s = rel(sc), mq = rel(mo);
    const endX = Math.round((mq.l + mq.r) / 2), endY = Math.round(mq.t);
    if (bow) { bow.style.left = `${endX - 52}px`; bow.style.top = `${endY - 40}px`; }
    const P = (x: number, y: number): [number, number] => [s.l + x * s.w / 1200, s.t + y * s.h / 1680];
    const p1 = P(880, 480), p2 = P(320, 600), p3 = P(320, 1080), p4 = P(880, 1200), c1 = P(880, 560), c2 = P(320, 520), c3 = P(320, 1160), c4 = P(880, 1120);
    const x0 = h.r, y0 = h.b - Math.round(h.h * .1), xr = W - 30;
    const f = (q: [number, number]) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
    const d = `M${x0} ${y0} C${x0 + 160} ${y0} ${xr} ${y0 - 10} ${xr} ${y0 + 140} L${xr} ${p1[1] - 260}`
      + ` C${xr} ${p1[1] - 120} ${p1[0]} ${p1[1] - 200} ${f(p1)} C${f(c1)} ${f(c2)} ${f(p2)} L${f(p3)} C${f(c3)} ${f(c4)} ${f(p4)}`
      + ` L${p4[0].toFixed(1)} ${s.b - 40} C${p4[0].toFixed(1)} ${endY - 140} ${endX} ${endY - 160} ${endX} ${endY}`;
    lead.setAttribute("viewBox", `0 0 ${W} ${H}`); lead.style.width = `${W}px`; lead.style.height = `${H}px`;
    lp.setAttribute("d", d);
    const old = $(".scenes .thread"); if (old) old.style.display = "none";
    const L = lp.getTotalLength(); lp.style.strokeDasharray = `${L} ${L}`;
    const ys: number[] = []; for (let t = 0; t <= 400; t++) ys.push(lp.getPointAtLength(L * t / 400).y);
    const knots = [p1, p2, p3, p4].map((q) => {
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("cx", String(q[0])); c.setAttribute("cy", String(q[1])); c.setAttribute("r", "7"); lead.appendChild(c);
      let best = 0, bd = 1e9;
      for (let t = 0; t <= 400; t++) { const k = lp.getPointAtLength(L * t / 400); const dd = Math.hypot(k.x - q[0], k.y - q[1]); if (dd < bd) { bd = dd; best = t / 400; } }
      return { c, at: best, on: false };
    });
    let prog = 0, want = 0, raf = 0;
    const measure = () => { const b = root.getBoundingClientRect(), head = (innerHeight || 900) * .72 - b.top; let k = 0; while (k < 400 && ys[k + 1] <= head) k++; want = Math.max(k / 400, .02); };
    on(window, "scroll", measure, { passive: true }); measure();
    const t0 = performance.now();
    const step = () => {
      const intro = Math.min(1, (performance.now() - t0 - 1300) / 900);
      const target = intro <= 0 ? 0 : Math.min(want, want * intro);
      prog += (Math.max(prog, target) - prog) * .08;
      lp.style.strokeDashoffset = (L * (1 - prog)).toFixed(1);
      bow?.classList.toggle("tied", prog > .985);
      knots.forEach((k) => {
        const lit = prog >= k.at - .004; k.c.style.opacity = lit ? "1" : "0";
        if (lit && !k.on) { k.on = true; k.c.classList.add("lit"); later(() => k.c.classList.remove("lit"), 320); }
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    off.push(() => cancelAnimationFrame(raf));
  };
  void document.fonts.ready.then(() => later(initThread, 60));

  /* 5. 큰 글자 띠: 가운데 줄만 진하게, 마지막 줄은 하늘색이 채워지고 스티커가 튐 */
  const mio = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("on", e.isIntersecting)), { rootMargin: "-38% 0px -38% 0px" });
  $$(".moments li").forEach((el) => mio.observe(el));
  off.push(() => mio.disconnect());
  once($$(".moments .end"), (el) => { el.classList.add("on"); $$(".moments .stk").forEach((s, i) => later(() => hop(s, 18), 500 + i * 160)); }, .9);

  /* 6. QR 카드: 보이면 짧은 주소의 해시가 나타나며 빛남 */
  const fp = $(".fl-pre"), site = fp?.closest(".site");
  if (fp && site) {
    fp.classList.add("wait");
    once([site], () => later(() => { fp.classList.remove("wait"); fp.classList.add("glow"); later(() => fp.classList.remove("glow"), 1300); }, 500), .5);
    off.push(() => fp.classList.remove("wait"));
  }

  /* 7. 마지막 띠: 스티커가 85ms 간격으로 물결처럼 튐 */
  once($$(".band"), (band) => $$(".row .stk", band).forEach((s, i) => later(() => hop(s, 20), i * 85)), .5);

  return () => { off.forEach((fn) => fn()); timers.forEach(clearTimeout); root.classList.remove("m-on"); };
}
