"use client";
import { useEffect, useRef, type CSSProperties } from "react";

/** 오류 화면 그림. 색 면 위에 파란 끈과 동물 스티커를 얹는다(시안 Error*, MobileError*, WidgetError* 보드 10개).
 *  scene: cut 끊긴 끝(끈이 점선 물음표로 이어짐), tangle 엉킨 매듭, lock 자물쇠, clock 시계, apart 끊어진 두 끝.
 *  size: web 560x300 끈 10px, app 334x200 끈 8px, widget 336x180 끈 7px.
 *  끈 좌표는 560x300 기준으로 그리고 크기마다 같은 비율로 줄인다. 색은 .er 의 --er-* 변수에서 온다.
 *  // ponytail: app, widget 은 보드의 곡선 높이를 비율로만 줄인다. 보드와 픽셀이 같아야 하면 장면별 좌표를 따로 둔다 */
export type Scene = "cut" | "tangle" | "lock" | "clock" | "apart";
export type SceneSize = "web" | "app" | "widget";

const SIZE = {
  web: { w: 560, h: 300, r: 28, b: 6, line: 10 },
  app: { w: 334, h: 200, r: 24, b: 5, line: 8 },
  widget: { w: 336, h: 180, r: 20, b: 4, line: 7 },
} as const;
const BG: Record<Scene, string> = { cut: "sky", tangle: "orange", lock: "purple", clock: "yellow", apart: "green" };
const ROPE = "var(--er-p)";
const INK = "var(--er-ink)";

export default function ErrorScene({ scene, size = "web" }: { scene: Scene; size?: SceneSize }) {
  const { w, h, r, b, line } = SIZE[size];
  const k = w / 560; // 560 기준 좌표를 이 크기로 줄이는 비율
  const vh = h / k; // 그림 좌표계의 높이. 가운데(y 150)를 맞춰 위아래를 자른다
  const y0 = 150 - vh / 2;
  const sw = line / k; // 끈 굵기를 화면에서 line px 로 보이게
  const rope = (d: string, extra?: object) => <path d={d} stroke={ROPE} strokeWidth={sw} fill="none" strokeLinecap="round" strokeLinejoin="round" {...extra} />;
  const draw = { className: "draw", pathLength: 1 }; // 움직임: error.css 의 .draw 등. 기본 스타일은 완성 그림이다
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { // 움직임 줄이기면 SMIL 을 걷어 완성 그림으로 두고, 탭이 안 보이면 CSS 와 SMIL 을 멈춘다
    const el = ref.current, svg = el?.querySelector("svg");
    if (!el || !svg) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) svg.querySelectorAll("animate").forEach((a) => a.remove());
    const sync = () => { el.toggleAttribute("data-paused", document.hidden); document.hidden ? svg.pauseAnimations() : svg.unpauseAnimations(); };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  const head = (x: number, y: number, dir: 1 | -1) => [-9.8, 0, 9.8].map((dy) => <path key={dy} d={`M${x} ${y} l${14 * dir} ${dy}`} stroke={ROPE} strokeWidth={sw * 0.55} strokeLinecap="round" />);
  const strokeI = { stroke: INK, strokeWidth: 6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

  let art: React.ReactNode;
  if (scene === "cut") {
    art = <>
      {rope("M 138 150 C 210 60 280 60 320 140 S 380 230 400 160", draw)}
      <g className="fray">{head(400, 160, 1)}</g>
      <g className="pop">
        <circle className="ring" cx="470" cy="150" r="48" fill="var(--er-white)" fillOpacity=".55" stroke="var(--er-mute)" strokeWidth="4.5" strokeDasharray="9 14" />
        <text className="bob" x="470" y="150" textAnchor="middle" dominantBaseline="central" fontSize="40" fontWeight="700" fill="var(--er-mute)" fontFamily="LINESeedKR, sans-serif">?</text>
      </g>
    </>;
  } else if (scene === "tangle") {
    art = rope("M 138 150 C 190 150 200 90 240 96 C 300 104 250 210 290 206 C 330 202 290 92 330 92 C 372 92 352 186 318 170 C 290 156 370 150 422 150", { ...draw, children: <animate attributeName="d" values="M 138 150 C 190 150 200 90 240 96 C 300 104 250 210 290 206 C 330 202 290 92 330 92 C 372 92 352 186 318 170 C 290 156 370 150 422 150;M 138 150 C 194 150 210 104 244 106 C 296 114 262 196 290 192 C 320 188 298 106 328 106 C 362 106 348 176 320 164 C 296 154 368 150 422 150;M 138 150 C 190 150 200 90 240 96 C 300 104 250 210 290 206 C 330 202 290 92 330 92 C 372 92 352 186 318 170 C 290 156 370 150 422 150" dur="2.8s" begin="1.1s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" /> });
  } else if (scene === "lock") {
    art = <>
      {rope("M 138 150 C 180 110 210 190 252 160", draw)}
      {rope("M 422 150 C 380 110 350 190 308 160", draw)}
      <g className="pop"><g className="shake">
        <g className="shackle"><path d="M262 126 v-16 a18 18 0 0 1 36 0 v16" fill="none" {...strokeI} /></g>
        <rect x="248" y="126" width="64" height="58" rx="12" fill="var(--er-white)" {...strokeI} />
        <circle cx="280" cy="152" r="6" fill={INK} />
        <path d="M280 152 v14" {...strokeI} />
      </g></g>
    </>;
  } else if (scene === "clock") {
    art = <>
      {rope("M 138 150 C 180 100 210 190 246 156", draw)}
      {rope("M 314 150 C 350 110 380 190 422 150", { className: "flow", strokeDasharray: "2 20", opacity: ".6" })}
      <g className="pop">
        <circle cx="280" cy="150" r="36" fill="var(--er-white)" {...strokeI} />
        <path d="M280 152 l14 10" fill="none" {...strokeI} />
        <g className="hand"><path d="M280 152 V130" fill="none" {...strokeI} /></g>
      </g>
    </>;
  } else {
    art = <>
      <g className="reachL">{rope("M 138 150 C 180 90 220 90 246 150", draw)}{head(246, 150, 1)}</g>
      <g className="reachR">{rope("M 422 150 C 380 210 340 210 314 150", draw)}{head(314, 150, -1)}</g>
    </>;
  }

  const stk = (animal: string, bg: string, rot: number, x: number, dim?: boolean, tug?: string) => (
    <span className={["stk", dim && "dim", tug].filter(Boolean).join(" ")} style={{ "--bg": `var(--er-${bg})`, "--r": `${rot}deg`, left: `${(x / 560) * 100}%`, top: "50%", width: `${(96 / 560) * 100}%` } as CSSProperties}>
      <img src={`/avatars/${animal}.webp`} alt="" />
    </span>
  );
  return (
    <div ref={ref} className="scn" aria-hidden="true" style={{ width: w, aspectRatio: `${w} / ${h}`, "--scn-bg": `var(--er-${BG[scene]})`, "--scn-r": `${r}px`, "--stk-b": `${b}px` } as CSSProperties}>
      <svg viewBox={`0 ${y0} 560 ${vh}`}>{art}</svg>
      {stk("fox", "orange", -6, 90, false, scene === "tangle" ? "tug" : "")}
      {scene !== "cut" && stk("penguin", "blue", 6, 470, scene === "clock", scene === "tangle" ? "tug2" : "")}
    </div>
  );
}
