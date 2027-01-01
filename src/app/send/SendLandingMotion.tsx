"use client";

import { useEffect } from "react";
import { SEND_LANDING_MOTION_EN } from "./motion-text-en";

const KO: typeof SEND_LANDING_MOTION_EN = { copied: "복사됨", people: (n) => `${n}명`, scheduled: "예약했어요" };

// send 랜딩 움직임. 기준 코드는 시안 SendLanding 보드 스크립트(이야기 세 그림 등장, 실, 큰 글자 띠). 다른 섹션을 채우는 티켓이 motion() 안에 더한다.
// 움직임 줄이기 설정이면 m-on 을 붙이지 않아 처음부터 끝난 모습으로 두고 실은 다 그려 둔다.
export default function SendLandingMotion({ L = "ko" }: { L?: "ko" | "en" }) {
  useEffect(() => {
    const text = L === "en" ? SEND_LANDING_MOTION_EN : KO;
    const root = document.querySelector<HTMLElement>(".ll");
    if (!root) return;
    const offUi = tabsCopy(root, text.copied);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // 148명의 끝난 모습 그대로 두고, 다시 볼 움직임이 없으니 버튼은 숨긴다
      root.querySelectorAll<HTMLElement>(".replay").forEach((b) => { b.hidden = true; });
      const offT = thread(root, false);
      return () => { offUi(); offT(); };
    }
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
    const offThread = thread(root, true), offMotion = motion(root), offHero = heroMotion(root, text);
    return () => { io.disconnect(); timers.forEach(clearTimeout); offThread(); offMotion(); offHero(); offUi(); root.classList.remove("m-on"); };
  }, [L]);
  return null;
}

const EASE = "cubic-bezier(.2,.8,.2,1)";
function motion(root: HTMLElement): () => void {
  const off: (() => void)[] = [], timers: ReturnType<typeof setTimeout>[] = [];
  const $ = <T extends HTMLElement>(q: string, el: ParentNode = root) => el.querySelector<T>(q);
  const $$ = <T extends HTMLElement>(q: string, el: ParentNode = root) => Array.from(el.querySelectorAll<T>(q));
  const later = (fn: () => void, ms: number) => { timers.push(setTimeout(fn, ms)); };
  const once = (els: Element[], fn: (el: HTMLElement) => void, threshold = .3) => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { fn(e.target as HTMLElement); io.unobserve(e.target); } }), { threshold });
    els.forEach((el) => io.observe(el));
    off.push(() => io.disconnect());
  };
  // 스티커 튐: 제자리에서 위로 h 만큼 떴다 내려온다(회전은 --r 유지)
  const hop = (el: HTMLElement, h = 18) => {
    const r = getComputedStyle(el).getPropertyValue("--r").trim() || "0deg";
    el.animate([{ transform: `rotate(${r}) translateY(0)` }, { transform: `rotate(${r}) translateY(-${h}px)`, offset: .4 }, { transform: `rotate(${r}) translateY(0)` }], { duration: 560, easing: EASE });
  };

  /* 이야기 세 그림: 보이면 아래에서 올라오고 그림 안 줄이 차례로 나타남 */
  once($$(".loop .lc"), (lc) => {
    lc.classList.add("in");
    $$(".sm-li", lc).forEach((p, i) => p.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 520 + i * 160, easing: EASE, fill: "backwards" }));
    $(".when", lc)?.animate([{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }], { duration: 420, delay: 500, easing: "ease-out" });
  }, .35);

  /* 큰 글자 띠: 화면 가운데 줄만 진하게, 마지막 줄은 색이 채워지고 스티커가 튐 */
  const mio = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("on", e.isIntersecting)), { rootMargin: "-38% 0px -38% 0px" });
  $$(".moments li").forEach((el) => mio.observe(el));
  off.push(() => mio.disconnect());
  once($$(".moments .end"), (el) => { el.classList.add("on"); $$(".moments .stk").forEach((s, i) => later(() => hop(s, 18), 500 + i * 160)); }, .9);

  return () => { off.forEach((f) => f()); timers.forEach(clearTimeout); };
}

/* 한 가닥 실: 제목 밑줄 끝에서 오른쪽 여백으로 내려와 세 그림 뒤를 가로로 꿰고(틈에서만 보임) 큰 글자 띠 위 리본 매듭에서 끝난다.
   animate=false(움직임 줄이기)면 처음부터 다 그려 둔다. 너비가 바뀌면 다시 그린다. 경로는 DOM 위치로 재므로 세 그림이 가로로 놓인 961 이상에서만 보인다(CSS). */
// ponytail: 리사이즈마다 전체 재계산(디바운스 150ms). 그림 수가 늘면 경로 생성을 분리
function thread(root: HTMLElement, animate: boolean): () => void {
  let stop = () => {}, timer: ReturnType<typeof setTimeout> | undefined, dead = false, lastW = 0;
  const q = <T extends Element>(s: string) => root.querySelector<T>(s);
  const build = () => {
    stop(); stop = () => {};
    const lead = q<SVGSVGElement>(".lead-thread"), lp = lead?.querySelector<SVGPathElement>("path");
    const hl = q<HTMLElement>(".hero h1 .hl"), mo = q<HTMLElement>(".moments"), bow = q<SVGSVGElement>(".bow");
    const picEls = Array.from(root.querySelectorAll<HTMLElement>(".loop .lpic"));
    if (!lead || !lp || !hl || !mo || picEls.length < 3 || getComputedStyle(lead).display === "none") return;
    lead.querySelectorAll("circle").forEach((c) => c.remove());
    const rel = (el: HTMLElement) => { let x = 0, y = 0, e: HTMLElement | null = el; while (e && e !== root) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent as HTMLElement | null; } return { l: x, r: x + el.offsetWidth, t: y, b: y + el.offsetHeight, w: el.offsetWidth, h: el.offsetHeight }; };
    const W = root.offsetWidth, H = root.offsetHeight, h = rel(hl), mq = rel(mo), pics = picEls.map(rel);
    const endX = Math.round((mq.l + mq.r) / 2), endY = Math.round(mq.t);
    if (bow) { bow.style.left = `${endX - 52}px`; bow.style.top = `${endY - 40}px`; }
    const ym = Math.round((pics[0].t + pics[0].b) / 2), x1 = Math.round((pics[0].l + pics[0].r) / 2);
    const ya = pics[0].t - 92, p1: [number, number] = [x1, pics[0].t], p2: [number, number] = [(pics[0].r + pics[1].l) / 2, ym], p3: [number, number] = [(pics[1].r + pics[2].l) / 2, ym], p4: [number, number] = [pics[2].r, ym], xe = pics[2].r + 50;
    const x0 = h.r, y0 = h.b - Math.round(h.h * .1), xr = W - 30;
    const f = (p: [number, number]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    const d = `M${x0} ${y0} C${x0 + 160} ${y0} ${xr} ${y0 - 10} ${xr} ${y0 + 140} L${xr} ${ya - 60} Q${xr} ${ya} ${xr - 60} ${ya}`
      + ` L${x1 + 48} ${ya} Q${x1} ${ya} ${x1} ${ya + 48} L${f(p1)} L${x1} ${ym} L${f(p4)} L${xe - 30} ${ym} Q${xe} ${ym} ${xe} ${ym + 30}`
      + ` L${xe} ${endY - 200} C${xe} ${endY - 60} ${endX} ${endY - 160} ${endX} ${endY}`;
    lead.setAttribute("viewBox", `0 0 ${W} ${H}`); lead.style.width = `${W}px`; lead.style.height = `${H}px`;
    lp.setAttribute("d", d);
    const L = lp.getTotalLength(); lp.style.strokeDasharray = `${L} ${L}`;
    const at = (n: number) => lp.getPointAtLength(L * n / 400);
    const knots = [p1, p2, p3, p4].map((p) => {
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("cx", String(p[0])); c.setAttribute("cy", String(p[1])); c.setAttribute("r", "7"); lead.appendChild(c);
      let best = 0, bd = 1e9;
      for (let t = 0; t <= 400; t++) { const k = at(t), dd = Math.hypot(k.x - p[0], k.y - p[1]); if (dd < bd) { bd = dd; best = t / 400; } }
      return { c, at: best, on: false };
    });
    if (!animate) { lp.style.strokeDashoffset = "0"; knots.forEach((k) => { k.c.style.opacity = "1"; }); bow?.classList.add("tied"); return; }
    lp.style.strokeDashoffset = String(L);
    const ys: number[] = []; for (let t = 0; t <= 400; t++) ys.push(at(t).y);
    let prog = 0, want = 0, raf = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const measure = () => { const b = root.getBoundingClientRect(), head = (innerHeight || 900) * .72 - b.top; let k = 0; while (k < 400 && ys[k + 1] <= head) k++; want = Math.max(k / 400, .02); };
    addEventListener("scroll", measure, { passive: true }); measure();
    const t0 = performance.now();
    const step = () => {
      const intro = Math.min(1, (performance.now() - t0 - 1300) / 900);
      const target = intro <= 0 ? 0 : Math.min(want, want * intro);
      prog += (Math.max(prog, target) - prog) * .08;
      lp.style.strokeDashoffset = (L * (1 - prog)).toFixed(1);
      bow?.classList.toggle("tied", prog > .985);
      knots.forEach((k) => {
        const lit = prog >= k.at - .004; k.c.style.opacity = lit ? "1" : "0";
        if (lit && !k.on) { k.on = true; k.c.classList.add("lit"); timers.push(setTimeout(() => k.c.classList.remove("lit"), 320)); }
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    stop = () => { cancelAnimationFrame(raf); removeEventListener("scroll", measure); timers.forEach(clearTimeout); };
  };
  const start = () => { if (!dead) { lastW = root.offsetWidth; build(); } };
  void document.fonts.ready.then(() => { timer = setTimeout(start, 60); });
  const onResize = () => { if (root.offsetWidth === lastW) return; clearTimeout(timer); timer = setTimeout(start, 150); };
  addEventListener("resize", onResize);
  return () => { dead = true; clearTimeout(timer); removeEventListener("resize", onResize); stop(); };
}

// 탭(MCP, 도메인)은 선택한 탭의 패널만 보이게 하고, 복사 버튼은 코드 상자의 줄을 클립보드에 넣는다. 움직임 줄이기와 무관하게 동작한다.
export function tabsCopy(root: HTMLElement, copied: string, idleText?: string): () => void {
  const off: Array<() => void> = [];
  const on = (el: Element, ev: string, fn: EventListener) => { el.addEventListener(ev, fn); off.push(() => el.removeEventListener(ev, fn)); };
  root.querySelectorAll<HTMLElement>(".ctabs").forEach((grp) => {
    const tabs = Array.from(grp.querySelectorAll<HTMLElement>('[role="tab"]'));
    tabs.forEach((t) => on(t, "click", () => tabs.forEach((x) => {
      const sel = x === t;
      x.setAttribute("aria-selected", sel ? "true" : "false");
      x.tabIndex = sel ? 0 : -1;
      const pnl = root.querySelector<HTMLElement>("#" + x.getAttribute("aria-controls"));
      if (pnl) pnl.hidden = !sel;
    })));
  });
  root.querySelectorAll<HTMLButtonElement>(".code .copy").forEach((copy) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const idle = idleText ?? copy.textContent;
    on(copy, "click", () => {
      const text = Array.from(copy.closest(".code")?.querySelectorAll(".ln") ?? []).map((l) => l.textContent).join("\n");
      navigator.clipboard?.writeText(text).catch(() => {});
      copy.textContent = copied; copy.classList.add("done");
      clearTimeout(timer);
      timer = setTimeout(() => { copy.textContent = idle; copy.classList.remove("done"); }, 1600);
    });
    off.push(() => clearTimeout(timer));
  });
  return () => off.forEach((f) => f());
}

// 히어로: 진입(스티커, 제목 줄, 밑줄 실과 매듭, 설명) 다음 212명에서 148명 데모. 시안 SendLanding 보드 스크립트를 옮겼다.
function heroMotion(root: HTMLElement, text: typeof KO): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [], offs: (() => void)[] = [];
  const $ = <T extends HTMLElement>(q: string, el: ParentNode = root) => el.querySelector<T>(q);
  const $$ = <T extends HTMLElement>(q: string, el: ParentNode = root) => Array.from(el.querySelectorAll<T>(q));
  const anim = (el: Element | null | undefined, kf: Keyframe[], o: KeyframeAnimationOptions) => el?.animate?.(kf, o) ?? null;
  const rot = (el: Element) => getComputedStyle(el).getPropertyValue("--r").trim() || "0deg";
  const later = (fn: () => void, ms: number) => { timers.push(setTimeout(fn, ms)); };

  $$(".hero .deco > .stk, .hero .deco > .pair").forEach((el, i) => {
    const r = rot(el);
    anim(el, [
      { transform: `rotate(${r}) scale(0)`, opacity: 0 },
      { transform: `rotate(${r}) scale(1.12)`, opacity: 1, offset: 0.55 },
      { transform: `rotate(${r}) scale(.96)`, offset: 0.8 },
      { transform: `rotate(${r}) scale(1)`, opacity: 1 },
    ], { duration: 640, delay: 80 + i * 70, easing: EASE, fill: "backwards" });
  });
  $$(".hero h1 .li").forEach((el, i) => anim(el, [{ transform: "translateY(105%)" }, { transform: "none" }], { duration: 760, delay: 140 + i * 120, easing: EASE, fill: "backwards" }));
  anim($(".hero h1 .hl svg"), [{ clipPath: "inset(-20% 100% -20% 0)" }, { clipPath: "inset(-20% 0 -20% 0)" }], { duration: 700, delay: 620, easing: "cubic-bezier(.65,0,.35,1)", fill: "backwards" });
  anim($(".hero h1 .hl b"), [{ transform: "scale(0)" }, { transform: "scale(1.5)", offset: 0.6 }, { transform: "scale(1)" }], { duration: 420, delay: 1240, easing: "ease-out", fill: "backwards" });
  $$(".hero .lead, .hero .cta").forEach((el, i) => anim(el, [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: 420 + i * 90, easing: EASE, fill: "backwards" }));

  // 스티커: 무작위로 한 마리씩 튀고, 누르면 더 높이 튄다
  const hopping = new WeakSet<Element>();
  const hop = (el: Element | null | undefined, h?: number) => {
    if (!el || hopping.has(el)) return;
    hopping.add(el);
    const r = rot(el), y = h ?? 10 + Math.random() * 6;
    const a = anim(el, [
      { transform: `rotate(${r}) translateY(0) scale(1,1)` },
      { transform: `rotate(${r}) translateY(2px) scale(1.06,.92)`, offset: 0.12 },
      { transform: `rotate(${r}) translateY(-${y}px) scale(.96,1.05)`, offset: 0.42 },
      { transform: `rotate(${r}) translateY(0) scale(1.07,.9)`, offset: 0.7 },
      { transform: `rotate(${r}) translateY(-3px) scale(.99,1.01)`, offset: 0.85 },
      { transform: `rotate(${r}) translateY(0) scale(1,1)` },
    ], { duration: 720, easing: "linear" });
    if (a) a.onfinish = () => hopping.delete(el); else hopping.delete(el);
  };
  const visible = (el: Element) => { const b = el.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight && b.width > 0; };
  let last: Element | null = null, ht: ReturnType<typeof setTimeout>;
  const tick = () => {
    const list = $$(".hero .stk, .hero .pair").filter((el) => !el.matches(".pair .stk") && visible(el) && el !== last && !el.matches(":hover"));
    if (list.length) { last = list[Math.floor(Math.random() * list.length)]; hop(last); }
    ht = setTimeout(tick, 2600 + Math.random() * 2600);
  };
  ht = setTimeout(tick, 1800);
  offs.push(() => clearTimeout(ht));
  $$(".hero .stk").forEach((el) => {
    const f = () => hop(el.closest(".pair") ?? el, 18);
    el.addEventListener("click", f);
    offs.push(() => el.removeEventListener("click", f));
  });

  // 데모: 212명에서 빠질 사람이 빠지고 148명에게 예약, 실이 이어지고 보낸 뒤 열람과 클릭, 답장
  const tile = $(".hero .tile");
  if (tile) {
    const outs = $$(".sm-row.out", tile), sum = $(".sm-row.sum", tile), sumn = $(".sumn", tile), btn = $(".sm-btn", tile);
    const line = $(".dm-line path", tile), dot = $(".dm-line circle", tile), lis = $$(".sm-rep .sm-li", tile), stats = $$(".sm-stats b", tile), replay = $(".replay", tile);
    const finals = stats.map((b) => b.textContent ?? "");
    const btnText = btn?.textContent ?? "";
    let run = 0;
    const wait = (ms: number, id: number) => new Promise<void>((res) => later(() => { if (id === run) res(); }, ms));
    const count = (el: HTMLElement, from: number, to: number, ms: number, fmt: (n: number) => string) => {
      const t0 = performance.now(), id = run;
      const step = (t: number) => {
        if (id !== run) return;
        const k = Math.min(1, (t - t0) / ms);
        el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const reset = () => {
      tile.classList.add("pre");
      if (btn) { btn.classList.remove("press", "sent"); btn.textContent = btnText; }
      if (sumn) sumn.textContent = text.people(212);
      stats.forEach((b) => { b.textContent = "0"; });
      replay?.classList.remove("show");
    };
    const play = async () => {
      const id = ++run;
      reset();
      await wait(400, id);
      for (const o of outs) { o.style.opacity = "1"; o.style.transform = "none"; await wait(260, id); }
      if (sum) { sum.style.opacity = "1"; sum.style.transform = "none"; }
      if (sumn) count(sumn, 212, 148, 700, text.people);
      await wait(900, id);
      if (btn) { btn.classList.add("press"); await wait(160, id); btn.classList.remove("press"); btn.classList.add("sent"); btn.textContent = text.scheduled; }
      await wait(260, id);
      tile.classList.remove("pre");
      anim(line, [{ strokeDashoffset: 180 }, { strokeDashoffset: 0 }], { duration: 620, easing: "cubic-bezier(.65,0,.35,1)", fill: "forwards" });
      anim(dot, [{ transform: "scale(0)", opacity: 0 }, { transform: "scale(1.6)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], { duration: 420, delay: 600, easing: "ease-out", fill: "backwards" });
      lis.forEach((li) => { li.style.opacity = "0"; });
      await wait(700, id);
      stats.forEach((b, i) => { const v = parseInt(finals[i], 10); count(b, 0, v, 900, (n) => n + (finals[i].includes("%") ? "%" : "")); });
      await wait(700, id);
      for (const li of lis) { li.style.opacity = ""; anim(li, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: EASE }); await wait(360, id); }
      await wait(800, id);
      replay?.classList.add("show");
    };
    reset();
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.disconnect(); later(() => void play(), 600); } }), { threshold: 0.45 });
      io.observe(tile);
      offs.push(() => io.disconnect());
    } else later(() => void play(), 600);
    const again = () => void play();
    replay?.addEventListener("click", again);
    offs.push(() => replay?.removeEventListener("click", again));
    // 정리: 진행 중인 재생을 끊고 148명의 끝난 모습으로 되돌린다
    offs.push(() => {
      run++;
      tile.classList.remove("pre");
      if (btn) { btn.classList.remove("press", "sent"); btn.textContent = btnText; }
      if (sumn) sumn.textContent = text.people(148);
      stats.forEach((b, i) => { b.textContent = finals[i]; });
      lis.forEach((li) => { li.style.opacity = ""; });
      [...outs, sum].forEach((o) => { if (o) { o.style.opacity = ""; o.style.transform = ""; } });
    });
  }
  return () => { offs.forEach((f) => f()); timers.forEach(clearTimeout); };
}
