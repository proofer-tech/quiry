"use client";

import { useEffect } from "react";
import { tabsCopy } from "../send/SendLandingMotion";

// 움직임이 화면에 써 넣는 글. 영어 랜딩은 같은 모양을 넘긴다
export type TermMotionText = { signup: string; signedUp: string; copy: string; copied: string };
const KO: TermMotionText = { signup: "가입하기", signedUp: "가입했어요", copy: "복사", copied: "복사됨" };

const EASE = "cubic-bezier(.2,.8,.2,1)";
const IO = "cubic-bezier(.65,0,.35,1)";

// term 랜딩 움직임. 순서와 시간은 시안 TermLanding 보드 스크립트를 따른다.
// 탭과 복사는 늘 동작하고, 움직임 줄이기면 m-on 을 붙이지 않아 처음부터 끝난 모습이다.
export default function TermLandingMotion({ text = KO }: { text?: TermMotionText }) {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".tl");
    if (!root) return;
    const offUi = tabsCopy(root, text.copied, text.copy);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return offUi;
    root.classList.add("m-on");
    const offMotion = motion(root), offDemo = demo(root, text), offThread = thread(root);
    return () => { offThread(); offDemo(); offMotion(); offUi(); root.classList.remove("m-on"); };
  }, [text]);
  return null;
}

const all = (q: string, el: ParentNode) => Array.from(el.querySelectorAll<HTMLElement>(q));
const one = (q: string, el: ParentNode) => el.querySelector<HTMLElement>(q);

function timerBag() {
  const ids: ReturnType<typeof setTimeout>[] = [];
  return { later: (fn: () => void, ms: number) => { ids.push(setTimeout(fn, ms)); }, clear: () => ids.forEach(clearTimeout) };
}

function once(els: (Element | null)[], fn: (el: HTMLElement) => void, threshold: number): () => void {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { fn(e.target as HTMLElement); io.unobserve(e.target); } }), { threshold });
  els.forEach((el) => { if (el) io.observe(el); });
  return () => io.disconnect();
}

// 히어로 진입, 스티커 튐, 장면 등장, 큰 글자 띠, 마지막 띠
function motion(root: HTMLElement): () => void {
  const { later, clear } = timerBag();
  const offs: (() => void)[] = [clear];
  const rot = (el: Element) => getComputedStyle(el).getPropertyValue("--r").trim() || "0deg";
  const rise = (el: Element | null, y: number, o: KeyframeAnimationOptions) =>
    el?.animate([{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: "none" }], { easing: EASE, fill: "backwards", ...o });

  all(".hero .deco > .stk, .hero .deco > .pair", root).forEach((el, i) => {
    const r = rot(el);
    el.animate([
      { transform: `rotate(${r}) scale(0)`, opacity: 0 },
      { transform: `rotate(${r}) scale(1.12)`, opacity: 1, offset: .55 },
      { transform: `rotate(${r}) scale(.96)`, offset: .8 },
      { transform: `rotate(${r}) scale(1)`, opacity: 1 },
    ], { duration: 640, delay: 80 + i * 70, easing: EASE, fill: "backwards" });
  });
  all(".hero h1 .li", root).forEach((el, i) => el.animate([{ transform: "translateY(105%)" }, { transform: "none" }], { duration: 760, delay: 140 + i * 120, easing: EASE, fill: "backwards" }));
  one(".hero h1 .hl svg", root)?.animate([{ clipPath: "inset(-20% 100% -20% 0)" }, { clipPath: "inset(-20% 0 -20% 0)" }], { duration: 700, delay: 620, easing: IO, fill: "backwards" });
  one(".hero h1 .hl b", root)?.animate([{ transform: "scale(0)" }, { transform: "scale(1.5)", offset: .6 }, { transform: "scale(1)" }], { duration: 420, delay: 1240, easing: "ease-out", fill: "backwards" });
  all(".hero .lead, .hero .cta", root).forEach((el, i) => rise(el, 16, { duration: 600, delay: 420 + i * 90 }));

  // 스티커: 무작위로 한 마리씩 튀고, 누르면 더 높이 튄다
  const hopping = new WeakSet<Element>();
  const hop = (el: Element | null, h?: number) => {
    if (!el || hopping.has(el)) return;
    hopping.add(el);
    const r = rot(el), y = h ?? 10 + Math.random() * 6;
    const a = el.animate([
      { transform: `rotate(${r}) translateY(0) scale(1,1)` },
      { transform: `rotate(${r}) translateY(2px) scale(1.06,.92)`, offset: .12 },
      { transform: `rotate(${r}) translateY(-${y}px) scale(.96,1.05)`, offset: .42 },
      { transform: `rotate(${r}) translateY(0) scale(1.07,.9)`, offset: .7 },
      { transform: `rotate(${r}) translateY(-3px) scale(.99,1.01)`, offset: .85 },
      { transform: `rotate(${r}) translateY(0) scale(1,1)` },
    ], { duration: 720, easing: "linear" });
    a.onfinish = () => hopping.delete(el);
  };
  const visible = (el: Element) => { const b = el.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight && b.width > 0; };
  let last: Element | null = null, ht: ReturnType<typeof setTimeout>;
  const tick = () => {
    const list = all(".stk, .pair", root).filter((el) => !el.matches(".pair .stk") && visible(el) && el !== last && !el.matches(":hover"));
    if (list.length) { last = list[Math.floor(Math.random() * list.length)]; hop(last); }
    ht = setTimeout(tick, 2600 + Math.random() * 2600);
  };
  ht = setTimeout(tick, 1800);
  offs.push(() => clearTimeout(ht));
  all(".stk", root).forEach((el) => {
    const f = () => hop(el.closest(".pair") ?? el, 18);
    el.addEventListener("click", f);
    offs.push(() => el.removeEventListener("click", f));
  });

  // 장면: 좌우 교차로 들어오고, 그림 안에서 한 번씩 움직인다
  offs.push(once(all(".scene", root), (sc) => {
    sc.classList.add("in");
    later(() => hop(one(".pic .stk", sc), 16), 650);
    one(".when", sc)?.animate([{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }], { duration: 420, delay: 500, easing: "ease-out" });
    all(".pic .from, .pic .ans, .pic .rep", sc).forEach((p, i) => rise(p, 10, { duration: 460, delay: 620 + i * 320 }));
    const nr = one(".pic tr.new", sc), csv = one(".pic .csv", sc);
    if (nr) { rise(nr, -10, { duration: 480, delay: 640 }); later(() => { nr.classList.add("flash"); later(() => nr.classList.remove("flash"), 60); }, 1100); }
    if (csv) later(() => { csv.classList.add("pulse"); later(() => csv.classList.remove("pulse"), 700); }, 1500);
  }, .35));

  // 큰 글자 띠: 화면 가운데 줄만 진하게, 마지막 줄은 풀색이 채워지고 스티커가 튄다
  const mio = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("on", e.isIntersecting)), { rootMargin: "-38% 0px -38% 0px" });
  all(".moments li", root).forEach((el) => mio.observe(el));
  offs.push(() => mio.disconnect());
  offs.push(once(all(".moments .end", root), (el) => { el.classList.add("on"); all(".moments .stk", root).forEach((s, i) => later(() => hop(s, 18), 500 + i * 160)); }, .9));

  // 마지막 띠: 스티커가 차례로 튄다
  offs.push(once(all(".band", root), (band) => all(".row .stk", band).forEach((s, i) => later(() => hop(s, 20), i * 85)), .5));

  return () => offs.forEach((f) => f());
}

// 히어로 데모: 적기 -> 체크 -> 가입 -> 실 -> 동의 표 -> 이력. 끝나면 다시 보기가 나온다
function demo(root: HTMLElement, text: TermMotionText): () => void {
  const tile = one(".hero .tile", root);
  if (!tile) return () => {};
  const { later, clear } = timerBag();
  const typed = all("[data-type]", tile), pick = one(".dm-pick", tile), pre = one(".dm-pre", tile), send = one(".dm-send", tile);
  const line = tile.querySelector<SVGPathElement>(".dm-line path"), dot = tile.querySelector<SVGCircleElement>(".dm-line circle");
  const box = one(".dm-box", tile), replay = one(".replay", tile);
  const parts = box ? all(".from, .ans, .rep", box) : [];
  const show = (el: Element, from: string, duration: number) => el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { duration, easing: EASE });
  let run = 0;
  // 끝난 모습(서버가 낸 마크업)과 시작 전 모습을 오간다
  const set = (done: boolean) => {
    typed.forEach((el) => { el.textContent = done ? el.dataset.type! : ""; el.classList.remove("typing-now"); });
    pick?.classList.toggle("on", done);
    if (send) { send.classList.remove("sent", "press"); send.textContent = text.signup; }
    line?.getAnimations().forEach((a) => a.cancel());
    if (line) line.style.strokeDashoffset = done ? "" : "180";
    if (dot) dot.style.opacity = done ? "" : "0";
    if (box) { box.style.opacity = done ? "" : "0"; box.style.transform = done ? "" : "translateY(16px)"; }
    parts.forEach((p) => { p.style.opacity = done ? "" : "0"; });
    replay?.classList.remove("show");
  };
  const wait = (ms: number, id: number) => new Promise<void>((res) => later(() => { if (id === run) res(); }, ms));
  const type = (el: HTMLElement, speed: number, id: number) => new Promise<void>((res) => {
    const value = el.dataset.type!;
    let i = 0;
    el.classList.add("typing-now");
    const step = () => {
      if (id !== run) return;
      el.textContent = value.slice(0, ++i);
      if (i < value.length) later(step, speed + Math.random() * 40);
      else later(() => { el.classList.remove("typing-now"); res(); }, 220);
    };
    later(step, 200);
  });
  const play = async () => {
    const id = ++run;
    set(false);
    await wait(300, id);
    pre?.animate([{ boxShadow: "0 0 0 0 rgba(77,124,15,.5)" }, { boxShadow: "0 0 0 10px rgba(77,124,15,0)" }], { duration: 900, easing: "ease-out" });
    if (typed[0]) await type(typed[0], 90, id);
    await wait(200, id);
    if (typed[1]) await type(typed[1], 38, id);
    if (pick) { pick.classList.add("on"); pick.animate([{ transform: "scale(.9)" }, { transform: "scale(1.06)", offset: .6 }, { transform: "none" }], { duration: 360, easing: "ease-out" }); }
    await wait(550, id);
    if (send) { send.classList.add("press"); await wait(160, id); send.classList.remove("press"); send.classList.add("sent"); send.textContent = text.signedUp; }
    await wait(200, id);
    line?.animate([{ strokeDashoffset: 180 }, { strokeDashoffset: 0 }], { duration: 620, easing: IO, fill: "forwards" });
    await wait(560, id);
    if (dot) { dot.style.opacity = "1"; dot.animate([{ transform: "scale(0)" }, { transform: "scale(1.6)", offset: .6 }, { transform: "scale(1)" }], { duration: 360, easing: "ease-out" }); }
    if (box) { box.style.opacity = ""; box.style.transform = ""; show(box, "translateY(16px) scale(.98)", 520); }
    for (let k = 0; k < parts.length; k++) {
      await wait(k ? 380 : 320, id);
      parts[k].style.opacity = "";
      show(parts[k], "translateY(10px)", 440);
    }
    await wait(900, id);
    replay?.classList.add("show");
  };
  const again = () => void play();
  set(false);
  const offIo = once([tile], () => later(again, 700), .45);
  replay?.addEventListener("click", again);
  return () => { run++; offIo(); clear(); replay?.removeEventListener("click", again); set(true); };
}

// 한 가닥 실: 제목 밑줄 끝에서 오른쪽 여백을 따라 내려와 장면 셋을 잇고 큰 글자 띠 위 리본 매듭에서 끝난다.
// 스크롤에 맞춰 그어진다. .lead-thread 가 숨는 폭(CSS)에서는 장면의 정지 실을 그대로 둔다.
// ponytail: 폭이 바뀔 때만 다시 잰다. 글꼴 밖의 이유로 위쪽 높이가 바뀌면 ResizeObserver 로 바꾼다
function thread(root: HTMLElement): () => void {
  let stop = () => {}, timer: ReturnType<typeof setTimeout> | undefined, dead = false, lastW = 0;
  const build = () => {
    stop(); stop = () => {};
    const lead = root.querySelector<SVGSVGElement>(".lead-thread"), lp = lead?.querySelector<SVGPathElement>("path");
    const hl = one(".hero h1 .hl", root), sc = one(".scenes", root), mo = one(".moments", root);
    const old = root.querySelector<SVGSVGElement>(".scenes .thread"), bow = root.querySelector<SVGSVGElement>(".bow");
    if (!lead || !lp || !hl || !sc || !mo || getComputedStyle(lead).display === "none") return;
    const rel = (el: HTMLElement) => { let x = 0, y = 0, e: HTMLElement | null = el; while (e && e !== root) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent as HTMLElement | null; } return { l: x, r: x + el.offsetWidth, t: y, b: y + el.offsetHeight, w: el.offsetWidth, h: el.offsetHeight }; };
    const W = root.offsetWidth, H = root.offsetHeight, h = rel(hl), s = rel(sc), mq = rel(mo);
    const endX = Math.round((mq.l + mq.r) / 2), endY = Math.round(mq.t);
    if (bow) { bow.style.left = `${endX - 52}px`; bow.style.top = `${endY - 40}px`; }
    type Pt = [number, number];
    const P = (x: number, y: number): Pt => [s.l + x * s.w / 1200, s.t + y * s.h / 1680];
    const p1 = P(880, 480), p2 = P(320, 600), p3 = P(320, 1080), p4 = P(880, 1200), c1 = P(880, 560), c2 = P(320, 520), c3 = P(320, 1160), c4 = P(880, 1120);
    const x0 = h.r, y0 = h.b - Math.round(h.h * .1), xr = W - 30;
    const f = (q: Pt) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
    const d = `M${x0} ${y0} C${x0 + 160} ${y0} ${xr} ${y0 - 10} ${xr} ${y0 + 140} L${xr} ${p1[1] - 260}`
      + ` C${xr} ${p1[1] - 120} ${p1[0]} ${p1[1] - 200} ${f(p1)} C${f(c1)} ${f(c2)} ${f(p2)} L${f(p3)} C${f(c3)} ${f(c4)} ${f(p4)}`
      + ` L${p4[0].toFixed(1)} ${s.b - 40} C${p4[0].toFixed(1)} ${endY - 140} ${endX} ${endY - 160} ${endX} ${endY}`;
    lead.setAttribute("viewBox", `0 0 ${W} ${H}`); lead.style.width = `${W}px`; lead.style.height = `${H}px`;
    lp.setAttribute("d", d);
    if (old) old.style.display = "none";
    const L = lp.getTotalLength();
    lp.style.strokeDasharray = `${L} ${L}`; lp.style.strokeDashoffset = String(L);
    const pts = Array.from({ length: 401 }, (_, t) => lp.getPointAtLength(L * t / 400));
    const knots = [p1, p2, p3, p4].map((q) => {
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("cx", String(q[0])); c.setAttribute("cy", String(q[1])); c.setAttribute("r", "7"); lead.appendChild(c);
      let best = 0, bd = 1e9;
      pts.forEach((k, t) => { const dd = Math.hypot(k.x - q[0], k.y - q[1]); if (dd < bd) { bd = dd; best = t / 400; } });
      return { c, at: best, on: false };
    });
    let prog = 0, want = 0, raf = 0;
    const { later, clear } = timerBag();
    const measure = () => { const head = (innerHeight || 900) * .72 - root.getBoundingClientRect().top; let k = 0; while (k < 400 && pts[k + 1].y <= head) k++; want = Math.max(k / 400, .02); };
    addEventListener("scroll", measure, { passive: true }); measure();
    const t0 = performance.now();
    const step = () => {
      const intro = Math.min(1, (performance.now() - t0 - 1300) / 900);
      const target = intro <= 0 ? 0 : Math.min(want, want * intro);
      prog += (Math.max(prog, target) - prog) * .08;
      lp.style.strokeDashoffset = (L * (1 - prog)).toFixed(1);
      bow?.classList.toggle("tied", prog > .985);
      knots.forEach((k) => {
        const lit = prog >= k.at - .004;
        k.c.style.opacity = lit ? "1" : "0";
        if (lit && !k.on) { k.on = true; k.c.classList.add("lit"); later(() => k.c.classList.remove("lit"), 320); }
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    stop = () => {
      cancelAnimationFrame(raf); removeEventListener("scroll", measure); clear();
      knots.forEach((k) => k.c.remove()); lp.removeAttribute("d"); bow?.classList.remove("tied");
      // 숨는 폭에서 크기가 남으면 문서가 옆으로 넘치므로 되돌린다
      lead.removeAttribute("style"); if (old) old.style.display = "";
    };
  };
  const start = () => { if (!dead) { lastW = root.offsetWidth; build(); } };
  void document.fonts.ready.then(() => { timer = setTimeout(start, 60); });
  const onResize = () => { if (root.offsetWidth === lastW) return; clearTimeout(timer); timer = setTimeout(start, 150); };
  addEventListener("resize", onResize);
  return () => { dead = true; clearTimeout(timer); removeEventListener("resize", onResize); stop(); };
}
