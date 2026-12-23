import type { CSSProperties, ReactNode } from "react";
import { t, type Locale } from "@/lib/i18n";
import { CtaLink } from "@/components/track";
import OpenWidget from "./OpenWidget";
import FamilyThreads from "./FamilyThreads";
import "./FamilyLandingB.css";
import PackName, { type PackApp } from "@/components/PackName";
import { getPlanTable } from "@/lib/plan-table";
import { chatBaseUrl, formBaseUrl, linkBaseUrl, sendBaseUrl } from "@/lib/base-url";

// 패밀리 랜딩 아래쪽 절반: AI Native, 쓰던 AI로, 요금, FAQ, 마지막 띠. 화면 정본은 design/snapshot/boards/FamilyLanding.dc.html
// 움직임(스크롤 등장, 끈 그리기)과 복사 동작은 이 티켓 범위 밖이라 정적이다. 위쪽 절반은 같은 .flb 래퍼 안에서 A1 컴포넌트가 맡는다
// ponytail: 시안의 스티커는 보드 전용 blob 이라 public/avatars 의 같은 배경색 동물로 갈음한다. 시안 원본 이미지가 들어오면 AV 표만 바꾼다
const AV: Record<string, string> = { otter: "sky", fox: "orange", penguin: "blue", deer: "lime", duck: "orange", rabbit: "pink", seal: "mint", panda: "yellow", sparrow: "red", giraffe: "green" };

function Stk({ a, r, style }: { a: string; r: number; style?: CSSProperties }) {
  return <span className="stk" style={{ "--bg": `var(--c-${AV[a]})`, "--r": `${r}deg`, ...style } as CSSProperties}><img src={`/avatars/${a}.webp`} alt="" /></span>;
}

const lines = (s: string): ReactNode[] => s.split("\n").flatMap((x, i) => (i ? [<br key={i} />, x] : [x]));
// 시안 그대로의 크레딧 표기 숫자(문의 대화, 설문 응답, 메일, 링크 클릭, 동의, SMS). 서버의 plans 값이 이 앱에 없어서 한 곳에 모아 둔다
const SVG = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const CHECK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>;

// 앱 켜기 카드의 줄: 앱 색, 아이콘, 상태
const ROWS = [
  { k: "lead", fa: "#6D28D9", fs: "#F3EEFF", sw: "lock", icon: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></> },
  { k: "inbox", fa: "#344FE0", fs: "#EEF2FF", sw: "on", icon: <><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></> },
  { k: "form", fa: "#0E7581", fs: "#E8F6F7", sw: "on", icon: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></> },
  { k: "link", fa: "#0A7BC4", fs: "#E6F4FC", sw: "on", icon: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></> },
  { k: "send", fa: "#C2410C", fs: "#FFF1E8", sw: "", icon: <><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" /></> },
] as const;

export default function FamilyLandingB({ L }: { L: Locale }) {
  const T = (k: string) => t(L, `flb.${k}`);
  const login = "/login";
  // 개별팩 이름과 가격은 plan-table 표에서 읽는다. 표 값을 바꾸면 이 줄이 따라 바뀐다
  const PACKS = ["chat", "send", "form", "term", "link"].map((c) => getPlanTable().appPacks[c]).filter(Boolean);
  // 팝오버의 각 줄은 그 앱 랜딩 요금으로 간다. term 랜딩은 아직 없어 아래 개별팩 줄로, send 는 영어 랜딩이 없어 한국어로 보낸다
  const en = L === "en" ? "/en" : "";
  const packHref = (app: string) => ({ chat: `${chatBaseUrl()}${en}/#pricing`, send: `${sendBaseUrl()}/#pricing`, form: `${formBaseUrl()}${en}/#pricing`, link: `${linkBaseUrl()}${en}/#pricing` } as Record<string, string>)[app] ?? "#singles";
  const won = (n: number) => (L === "en" ? `KRW ${n.toLocaleString("en-US")}` : `${n.toLocaleString("ko-KR")}원`);
  return (
    <>
      <section className="sec install" id="install" aria-labelledby="install-t">
        <div className="wrap grid">
          <div className="txt">
            <span className="kick">{T("install.kick")}</span>
            <h2 id="install-t">{lines(T("install.title"))}</h2>
            <p>{T("install.body")}</p>
            <div className="code prompt">
              <button type="button" className="copy" data-done={T("install.copied")}>{T("install.copy")}</button>
              <span className="ln"><span className="k">{T("install.p.k")}</span>{T("install.p.a")}<span className="s">{T("install.p.s1")}</span>{T("install.p.b")}<span className="s">{T("install.p.s2")}</span>{" "}{T("install.p.c")}</span>
            </div>
            <p className="fl-mcp"><b>{T("install.mcp")}</b>{T("install.mcpBody")}</p>
          </div>
          <svg className="fl-itie" viewBox="0 0 1320 597" aria-hidden="true"><path data-thread="install" d="M620 449 C690 449 722 234 802 234" /><circle cx="620" cy="449" r="7" /><circle cx="802" cy="234" r="7" /></svg>
          <div className="fl-on" aria-label={T("on.label")}>
            <Stk a="fox" r={-8} style={{ left: 26, top: 22, width: 68 }} />
            <Stk a="penguin" r={7} style={{ right: 24, bottom: 22, width: 80 }} />
            <Stk a="deer" r={-4} style={{ right: 40, top: 36, width: 50 }} />
            <div className="fl-tog">
              {ROWS.map((r) => (
                <div className="r" key={r.k} style={{ "--fa": r.fa, "--fs": r.fs } as CSSProperties}>
                  <span className="ai"><svg {...SVG}>{r.icon}</svg></span>
                  <b>{T(`app.${r.k}`)}</b>
                  {r.k === "lead" && <span className="base">{T("on.base")}</span>}
                  <span className={`sw ${r.sw}`.trim()} aria-hidden="true" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="sec ai" aria-labelledby="ai-t">
        <div className="wrap grid">
          <div className="txt">
            <h2 id="ai-t">{lines(T("ai.title"))}</h2>
            <p>{T("ai.body")}</p>
            <div className="tools">{[1, 2, 3, 4].map((i) => <span key={i}>{T(`ai.tool${i}`)}</span>)}</div>
            <p className="fine">{T("ai.fine")}</p>
          </div>
          <div className="talk" aria-label={T("ai.talkLabel")}>
            <p className="q">{T("ai.q")}</p>
            <p className="typing" aria-hidden="true"><span /><span /><span /></p>
            <div className="a">
              {T("ai.a")}
              <ol>
                {[1, 2, 3].map((i) => <li key={i}><b>{T(`ai.liTag${i}`)}</b> {T(`ai.li${i}`)}<span className="src">{T(`app.${["form", "inbox", "lead"][i - 1]}`)}</span></li>)}
              </ol>
              <p className="tail">{T("ai.tail")}</p>
            </div>
            <div className="fl-picked" aria-label={T("ai.picked")}>
              <svg viewBox="0 0 420 80" preserveAspectRatio="none" aria-hidden="true"><path d="M0 44 C70 20 140 64 210 40 S350 18 420 42" /></svg>
              <Stk a="otter" r={-6} style={{ left: 8, top: 14, width: 52 }} />
              <Stk a="fox" r={5} style={{ left: 84, top: 22, width: 48 }} />
              <Stk a="rabbit" r={-4} style={{ left: 156, top: 10, width: 54 }} />
              <Stk a="seal" r={6} style={{ left: 232, top: 20, width: 48 }} />
              <Stk a="panda" r={-7} style={{ left: 304, top: 12, width: 52 }} />
              <b>{T("ai.pickedN")}</b>
            </div>
            <div className="draft"><b>{T("ai.draftT")}</b>{T("ai.draft")}</div>
          </div>
        </div>
      </section>

      <section className="sec price" id="pricing" aria-labelledby="price-t">
        <div className="wrap">
          <div className="head">
            <div className="fl-pdeco" aria-hidden="true">
              <Stk a="seal" r={-6} style={{ left: 40, top: -8, width: 72 }} />
              <Stk a="rabbit" r={7} style={{ right: 56, top: 40, width: 72 }} />
              <Stk a="sparrow" r={-4} style={{ right: 190, top: -20, width: 56 }} />
            </div>
            <h2 id="price-t">{lines(T("price.title"))}</h2>
            <p>{lines(T("price.body"))}</p>
          </div>
          <div className="plans">
            <svg className="fl-ptie" viewBox="0 0 1200 120" aria-hidden="true"><path d="M359 70 C450 20 570 14 658 52" /><circle cx="359" cy="70" r="7" /></svg>
            <div className="plan">
              <Stk a="otter" r={-6} />
              <span className="nm">Free</span>
              <span className="pr num">{T("price.free.price")}</span>
              <span className="for">{T("price.free.for")}</span>
              <ul>
                <li className="base">{CHECK}{T("price.free.base")}</li>
                <li>{CHECK}<span>{T("price.free.c1")}<small>{T("price.free.c1s")}</small></span></li>
                {[1, 2, 3].map((i) => <li key={i}>{CHECK}{T(`price.free.l${i}`)}</li>)}
              </ul>
              <CtaLink cta="start_free" spot="landing-pricing" className="btn line" href={login}>{T("price.free.cta")}</CtaLink>
            </div>
            <div className="plan pro">
              <svg className="heart" viewBox="0 0 120 100" aria-hidden="true"><path className="halo" d="M8 92 C26 98 44 92 58 80 C30 60 16 44 20 28 C24 12 46 8 58 26 C70 8 94 12 98 28 C102 44 86 60 58 80" /><path d="M8 92 C26 98 44 92 58 80 C30 60 16 44 20 28 C24 12 46 8 58 26 C70 8 94 12 98 28 C102 44 86 60 58 80" /><circle cx="8" cy="92" r="6" /></svg>
              <span className="nm">Business+</span>
              <span className="pr num">{T("price.biz.price")}<small>{T("price.biz.unit")}</small></span>
              <span className="for">{T("price.biz.for")}</span>
              <ul>
                <li className="base">{CHECK}{T("price.biz.base")}</li>
                <li>{CHECK}<span>{T("price.biz.c1")}<small>{T("price.biz.c1s")}</small></span></li>
                {[1, 2, 3, 4].map((i) => <li key={i}>{CHECK}{T(`price.biz.l${i}`)}</li>)}
                <li>{CHECK}<span>{T("price.biz.sms")}<small>{T("price.biz.smss")}</small></span></li>
                {[5, 6].map((i) => <li key={i}>{CHECK}{T(`price.biz.l${i}`)}</li>)}
                <li>{CHECK}<span className="ptip-line">{T("price.biz.packs")}<span className="ptip"><button type="button" className="ptip-b" aria-label={T("price.biz.packsAria")} aria-haspopup="true">?</button><span className="ptip-pop"><span className="ptip-in">{PACKS.map((p) => <a key={p.code} href={packHref(p.app)} aria-label={`${p.app} Business: ${T(`price.biz.pack.${p.app}`)}`}><PackName app={p.app as PackApp} bare /><small aria-hidden="true">{T(`price.biz.pack.${p.app}`)}</small></a>)}</span></span></span></span></li>
              </ul>
              {/* 결제 플래그가 꺼져 있는 동안 Business 시작은 도입 문의다 */}
              <OpenWidget spot="landing-pricing-business" className="btn">{T("price.biz.cta")}</OpenWidget>
              <a className="alt" href="#singles">{T("price.biz.alt")}</a>
            </div>
            <div className="plan ptn">
              <span className="nm">Partner</span>
              <span className="pr">{T("price.ptn.price")}</span>
              <span className="for">{T("price.ptn.for")}</span>
              <ul>
                <li className="base">{CHECK}{T("price.ptn.base")}</li>
                {[1, 2, 3].map((i) => <li key={i}>{CHECK}{T(`price.ptn.l${i}`)}</li>)}
              </ul>
              <OpenWidget spot="landing-pricing" className="btn">{T("price.ptn.cta")}</OpenWidget>
            </div>
          </div>
          <div className="singles" id="singles" aria-labelledby="singles-t">
            <h3 id="singles-t">{T("singles.title")}<small>{T("singles.sub")}</small></h3>
            {PACKS.map((p) => <span className="pk" key={p.code}><PackName app={p.app as PackApp} /><b className="num">{won(p.price_won)}</b></span>)}
          </div>
          <div className="crs" aria-labelledby="crs-t">
            <h3 id="crs-t">{T("crs.title")}</h3>
            <p>{T("crs.note")}</p>
          </div>
        </div>
      </section>

      <section className="sec faq" id="faq" aria-labelledby="faq-t">
        <div className="wrap grid">
          <div className="fl-faqhd"><h2 id="faq-t">{T("faq.title")}</h2>
            <div className="fl-garland" aria-hidden="true">
              <svg viewBox="0 0 420 280"><path d="M10 16 Q210 190 410 16" /><circle cx="10" cy="16" r="7" /><circle cx="410" cy="16" r="7" /><path d="M82 67 V101" /><circle cx="82" cy="67" r="5" /><path d="M178 101 V123" /><circle cx="178" cy="101" r="5" /><path d="M266 96 V118" /><circle cx="266" cy="96" r="5" /><path d="M354 58 V92" /><circle cx="354" cy="58" r="5" /></svg>
              <Stk a="otter" r={-6} style={{ left: 53, top: 101, width: 58 }} />
              <Stk a="fox" r={5} style={{ left: 145, top: 123, width: 66 }} />
              <Stk a="giraffe" r={-5} style={{ left: 238, top: 118, width: 56 }} />
              <Stk a="penguin" r={7} style={{ left: 324, top: 92, width: 60 }} />
            </div>
          </div>
          <div>
            {[1, 2, 3, 4, 5].map((i) => <details key={i} open={i === 1}><summary>{T(`faq.q${i}`)}</summary><p>{T(`faq.a${i}`)}</p></details>)}
          </div>
        </div>
      </section>

      <section className="band" id="contact" aria-labelledby="band-t">
        <div className="row" aria-hidden="true">
          <Stk a="otter" r={-6} /><Stk a="fox" r={5} /><Stk a="penguin" r={7} />
        </div>
        <div className="wrap">
          <h2 id="band-t">{lines(T("band.title"))}</h2>
          <p>{T("band.body")}</p>
          <div className="cta">
            <CtaLink cta="start_free" spot="landing-band" className="btn" href={login}>{T("band.start")}</CtaLink>
            <OpenWidget spot="landing-band" className="btn line">{T("band.contact")}</OpenWidget>
          </div>
        </div>
      </section>
      <FamilyThreads />
    </>
  );
}
