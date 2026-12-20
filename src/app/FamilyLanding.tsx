import { Fragment } from "react";
import { t, type Locale } from "@/lib/i18n";
import FamilyLandingB from "./FamilyLandingB";
import "./family-landing.css";
import FamilyMotion from "./FamilyMotion";
import SiteFooter from "@/components/SiteFooter";

// quiry.me 패밀리 랜딩 위쪽 절반: 머리, 히어로, 고객 상세, 앱 카드, 큰 글자 띠.
// 시안 design/snapshot/boards/FamilyLanding.dc.html 을 그대로 옮긴다. 아래 구역(설치, 요금, 자주 묻는 질문)은 FamilyLandingB 가 그린다.
// 문구는 i18n-family.ts 의 fl.* 키이고, 줄바꿈은 키 안의 | 로 나눈다.

const SVG = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const ICON = {
  inbox: <svg {...SVG}><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></svg>,
  link: <svg {...SVG}><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>,
  form: <svg {...SVG}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>,
  send: <svg {...SVG}><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" /></svg>,
  lead: <svg {...SVG}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>,
};
const GO = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

type App = "inbox" | "form" | "link" | "send";
const APPS: Record<App, { fa: string; fs: string; dm: string }> = {
  inbox: { fa: "#344FE0", fs: "#EEF2FF", dm: "chat.quiry.me" },
  form: { fa: "#0E7581", fs: "#E8F6F7", dm: "form.quiry.me" },
  link: { fa: "#0A7BC4", fs: "#E6F4FC", dm: "link.quiry.me" },
  send: { fa: "#C2410C", fs: "#FFF1E8", dm: "send.quiry.me" },
};
const look = (a: { fa: string; fs: string }) => ({ "--fa": a.fa, "--fs": a.fs }) as React.CSSProperties;

// 흩어진 이름표(스티커) 열 개와 실. 시안의 좌표 그대로다(폭 1200 기준 %와 px)
const SCATTER: [string, string, number, string, number, number][] = [
  ["duck", "orange", -10, "calc(14.167% - 41px)", 37, 82], ["otter", "sky", 9, "calc(19.333% - 29px)", 99, 58],
  ["fox", "orange", -6, "calc(27.917% - 26px)", 164, 52], ["deer", "lime", -5, "calc(36.667% - 34px)", 32, 68],
  ["panda", "yellow", 11, "calc(40.667% - 30px)", 88, 60], ["penguin", "blue", 6, "calc(53.333% - 43px)", 113, 86],
  ["rabbit", "pink", -12, "calc(58.750% - 27px)", 65, 54], ["seal", "mint", -7, "calc(74.833% - 36px)", 28, 72],
  ["sparrow", "red", 5, "calc(79.833% - 39px)", 89, 78], ["giraffe", "green", 10, "calc(90.500% - 29px)", 151, 58],
];
const SCATTER_PATHS = ["M170 78 C170 200 735 200 735 300", "M232 128 C232 223 151 223 151 300", "M335 190 C335 250 1081 250 1081 300", "M440 66 C440 195 1045 195 1045 300", "M488 118 C488 218 463 218 463 300", "M640 156 C640 235 129 235 129 300", "M705 92 C705 206 767 206 767 300", "M898 64 C898 194 431 194 431 300", "M958 128 C958 223 1055 223 1055 300", "M1086 180 C1086 246 163 246 163 300"];
// 끈 끝이 닿는 앱 카드(4열 중심 141, 447, 753, 1059 가장 가까운 쪽). 이후 물리 계산이 앱 카드별로 묶어 쓴다
const SCATTER_APP: App[] = ["link", "inbox", "send", "send", "form", "inbox", "link", "form", "send", "inbox"];
const SCATTER_ENDS = [735, 151, 1081, 1045, 463, 129, 767, 431, 1055, 163];

const stk = (animal: string, bg: string, r: number, pos: React.CSSProperties, key?: string | number) => (
  <span key={key} className="stk" style={{ "--bg": `var(--c-${bg})`, "--r": `${r}deg`, ...pos } as React.CSSProperties}><img src={`/avatars/${animal}.webp`} alt="" /></span>
);

export default async function FamilyLanding({ L = "ko" }: { L?: Locale }) {
  const T = (k: string) => t(L, `fl.${k}`);
  const lines = (k: string) => T(k).split("|").map((s, i) => <Fragment key={i}>{i > 0 && <br />}{s}</Fragment>);
  const hubApps: [App, React.CSSProperties][] = [
    ["inbox", { left: 72, top: 72, "--r": "-4deg" } as React.CSSProperties], ["link", { right: 72, top: 72, "--r": "5deg" } as React.CSSProperties],
    ["form", { left: 96, bottom: 72, "--r": "4deg" } as React.CSSProperties], ["send", { right: 96, bottom: 72, "--r": "-5deg" } as React.CSSProperties],
  ];
  return (
    <div className="flp" lang={L} style={{ position: "relative" }}>
      <FamilyMotion />
      <header className="hd">
        <div className="wrap">
          <a href="#" aria-label={T("nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
          <nav aria-label={T("nav.label")}>
            <a href="#apps">{T("nav.apps")}</a>
            <a href="#one">{T("nav.one")}</a>
            <a href="#install">{T("nav.install")}</a>
            <a href="#pricing">{T("nav.pricing")}</a>
            <a href="#faq">{T("nav.faq")}</a>
          </nav>
          <span className="sp" />
          <div className="acts">
            <a className="btn sm ghost" href="/login">{T("nav.login")}</a>
            <a className="btn sm" href="/login">{T("nav.start")}</a>
          </div>
        </div>
      </header>

      <section className="hero" aria-labelledby="hero-t">
        <svg className="fl-htie" viewBox="0 0 1440 760" aria-hidden="true"><path data-thread="hero-down" d="M1159 325 C1300 335 1340 500 1230 590 S1000 640 990 708" /><circle cx="990" cy="708" r="7" /></svg>
        <div className="deco" aria-hidden="true">
          {stk("fox", "orange", -6, { left: 132, top: 96, width: 104 })}
          {stk("otter", "sky", 6, { right: 150, top: 110, width: 88 })}
        </div>
        <div className="wrap txt">
          <h1 id="hero-t">
            <span className="ln"><span className="li">{T("hero.l1")}</span></span>
            <span className="ln"><span className="li hl"><span>{T("hero.l2")}</span>
              <svg className="hl-thread" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path data-thread="hero-underline" d="M0 6 C18 2 34 9 52 5 S84 2 100 5" /></svg><span className="hl-knot" aria-hidden="true" /></span></span>
          </h1>
          <p className="lead">{T("hero.lead1")}<br />{T("hero.lead2")}</p>
          <div className="cta">
            <a className="btn" href="/login">{T("hero.start")}</a>
            <a className="btn line" href="#apps">{T("hero.more")}</a>
          </div>
          <p className="fl-free">{T("hero.free")}</p>
        </div>
        <div className="wrap">
          <figure className="fl-hub" aria-label={T("hub.label")}>
            <svg className="ties" viewBox="0 0 1200 600" preserveAspectRatio="none" aria-hidden="true">
              <path data-thread="hub" data-app="inbox" d="M250 140 C300 150 260 200 292 210" /><path data-thread="hub" data-app="link" d="M950 140 C900 150 940 200 908 210" /><path data-thread="hub" data-app="form" d="M270 470 C320 470 270 420 292 400" /><path data-thread="hub" data-app="send" d="M930 470 C880 470 930 420 908 400" />
              <circle cx="292" cy="210" r="7" /><circle cx="908" cy="210" r="7" /><circle cx="292" cy="400" r="7" /><circle cx="908" cy="400" r="7" />
            </svg>
            {hubApps.map(([id, pos]) => (
              <div key={id} className="fl-app" style={{ ...look(APPS[id]), ...pos }}>
                <span className="ai">{ICON[id]}</span><span><b>{T(`app.${id}`)}</b><small>{APPS[id].dm}</small></span>
              </div>
            ))}
            <figure className="fl-shot">
              <span className="lb">{T("hub.lb")}</span>
              <img src="/landing/family-lead.png" alt={T("hub.alt")} width={1440} height={1000} />
            </figure>
          </figure>
        </div>
      </section>

      <section className="sec" id="apps" aria-labelledby="apps-t">
        <div className="wrap">
          <div className="head">
            <h2 id="apps-t">{lines("apps.h2")}</h2>
            <p>{lines("apps.p")}</p>
          </div>
          <div className="fl-apps">
            <div className="fl-scatter" aria-hidden="true">
              <svg viewBox="0 0 1200 300" preserveAspectRatio="none">
                {SCATTER_PATHS.map((d, i) => <path key={d} data-thread="scatter" data-app={SCATTER_APP[i]} d={d} />)}
                {SCATTER_ENDS.map((x) => <circle key={x} cx={x} cy={300} r={5} />)}
              </svg>
              {SCATTER.map(([a, bg, r, left, top, w], i) => stk(a, bg, r, { left, top, width: w, zIndex: (i % 3) + 1 }, a))}
            </div>
            <div className="fl-apps4">
              {(["inbox", "form", "link", "send"] as App[]).map((id) => {
                const a = APPS[id];
                const inner = (
                  <>
                    <div className="top"><span className="ai">{ICON[id]}</span><div><h3>{T(`app.${id}`)}</h3><span className="dm">{a.dm}</span></div></div>
                    <p>{T(`card.${id}`)}</p>
                    {id === "send" ? <span className="chip">{T("card.soon")}</span> : <span className="go">{T("card.go")}{GO}</span>}
                  </>
                );
                return id === "send"
                  ? <div key={id} className="fl-card" style={look(a)}>{inner}</div>
                  : <a key={id} className="fl-card" href={`https://${a.dm}/`} style={look(a)}>{inner}</a>;
              })}
            </div>
            <svg className="fl-ties" viewBox="0 0 1200 160" preserveAspectRatio="none" aria-hidden="true">
              {[141, 447, 753, 1059].map((x, i) => <path key={x} data-thread="merge" data-app={["inbox", "form", "link", "send"][i]} d={`M${x} 0 C${x} 90 600 70 600 160`} />)}
              {[141, 447, 753, 1059].map((x) => <circle key={x} cx={x} cy={0} r={7} />)}
              <circle cx="600" cy="160" r="8" />
            </svg>
            <div className="fl-card wide" style={look({ fa: "#6D28D9", fs: "#F3EEFF" })}>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div className="top"><span className="ai">{ICON.lead}</span><div><h3>{T("app.lead")}</h3><span className="dm">lead.quiry.me</span></div></div>
                <p>{T("card.lead")}</p>
                <span className="chip">{T("card.all")}</span>
              </div>
              <ul aria-label={T("lead.list")}>
                {[["#344FE0", "i1"], ["#0E7581", "i2"], ["#0A7BC4", "i3"], ["#C2410C", "i4"]].map(([d, k]) => (
                  <li key={k} style={{ "--d": d } as React.CSSProperties}><span className="d" aria-hidden="true" />{T(`lead.${k}`)}</li>
                ))}
              </ul>
            </div>
            <svg className="fl-tail" viewBox="0 0 10 152" preserveAspectRatio="none" aria-hidden="true"><path data-thread="tail" d="M5 0 V152" /></svg>
          </div>
        </div>
      </section>

      <section className="moments fl-one" id="one" aria-label={T("one.label")}>
        <svg className="fl-bow" viewBox="-52 -40 104 96" aria-hidden="true">
          <path d="M0 0 C-10 -22 -46 -26 -44 -4 C-42 14 -16 10 0 0" /><path d="M0 0 C10 -22 46 -26 44 -4 C42 14 16 10 0 0" />
          <path data-thread="ribbon" d="M-2 2 C-8 18 -18 34 -28 48" /><path d="M2 2 C8 18 18 34 28 48" /><circle cx="0" cy="0" r="6" />
        </svg>
        <span className="stk" aria-hidden="true" style={{ "--bg": "var(--c-orange)", "--r": "-10deg", right: 56, top: 24, width: 104 } as React.CSSProperties}><img src="/avatars/fox.webp" alt="" /></span>
        <div className="wrap">
          <ul>
            {([["link", 1], ["form", 2], ["inbox", 3], ["send", 4]] as [App, number][]).map(([id, n]) => (
              <li key={n} style={look(APPS[id])}><span className="big">{T(`one.l${n}`)}</span><span className="note"><span className="tag">{T(`app.${id}`)}</span>{T(`one.n${n}`)}</span></li>
            ))}
          </ul>
          <p className="end">{T("one.end")}</p>
        </div>
      </section>
      <div className="flb"><FamilyLandingB L={L} /></div>
      <SiteFooter L={L} switchTo />
    </div>
  );
}
