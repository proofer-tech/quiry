import type { Metadata } from "next";
import { t, type Locale } from "@/lib/i18n";
import SiteFooter from "@/components/SiteFooter";
import FamilySection from "@/components/FamilySection";
import { shareMeta } from "@/lib/seo";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import { JsonLd } from "@/components/JsonLd";
import { CHAT_ORIGIN } from "@/lib/base-url";
import OpenWidget from "./OpenWidget";
import PackName from "@/components/PackName";
import { SEED } from "@/lib/plan-table";
import { DEFAULT_BASE_URL } from "@/lib/base-url";
import { CtaLink } from "@/components/track";
import LandingMotion from "./LandingMotion";
import "./landing.css";

// 언어는 주소가 정한다: / 는 ko, /en 은 en. 쿠키와 Accept-Language 는 보지 않는다(구글 봇이 두 주소를 각각 보게 한다)
export function meta(L: Locale): Metadata {
  const url = L === "en" ? `${CHAT_ORIGIN}/en` : CHAT_ORIGIN;
  return {
    title: { absolute: t(L, "landing.meta.title") },
    description: t(L, "landing.meta.desc"),
    alternates: { canonical: url, languages: { ko: CHAT_ORIGIN, en: `${CHAT_ORIGIN}/en`, "x-default": CHAT_ORIGIN } },
    robots: { index: true, follow: true },
    // 네이버 서치어드바이저 소유 확인은 / 에만 둔다. 계정이 둘이라 값도 둘이다
    ...(L === "ko" ? { verification: { other: { "naver-site-verification": ["d052536b8ed542aaaa90b8dfd7250a76661601aa", "ab17b813e9b1e526fdb49fa53300c2fba92a3f71"] } } } : {}),
    ...shareMeta(L, t(L, "landing.meta.title"), t(L, "landing.meta.desc"), url),
  };
}

// 시안의 끈 로고(테마 색 동그라미)
const SYMBOL = <svg viewBox="-12.2 96.3 276.5 276.5" fill="none" stroke="currentColor" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M150,136 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V292 C150,352 212,350 212,306 C212,282 182,268 154,262 C180,256 200,240 210,216" /></svg>;

// 실의 끝점: .moments 윗변 가운데(svg 는 폭 1440 으로 가운데 정렬이라 x 는 늘 720). 리본이 같은 값을 쓴다
// ponytail: .moments 윗변 y 는 1440 이상 레이아웃에서 고정이라 상수로 둔다. 문단 높이가 바뀌면 이 값을 다시 잰다
const END = { x: 720, y: 3715 };
const THREAD_H = END.y + 40;
const FAQ = [1, 2, 3, 4, 5, 6, 7, 8, 9];
// 시안 그대로의 크레딧 표기 숫자(문의 대화, 메일, SMS, 알림톡). 서버의 plans 값이 이 앱에 없어서 한 곳에 모아 둔다
const lines = (s: string): React.ReactNode[] => s.split("\n").flatMap((x, i) => (i ? [<br key={i} />, x] : [x]));
const CHECK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>;
const CABLE = `M306 374 C520 360 800 382 1134 364 C1290 356 1396 390 1396 540 L1396 1490 C1396 1660 1000 1660 1000 1847 L1000 2327 C1000 2407 440 2367 440 2447 L440 2927 C440 3007 1000 2967 1000 3047 C1000 3340 ${END.x} 3420 ${END.x} ${END.y}`;

const stk = (animal: string, bg: string, r: number, pos: React.CSSProperties) => (
  <span className="stk" aria-hidden="true" style={{ "--bg": `var(--c-${bg})`, "--r": `${r}deg`, ...pos } as React.CSSProperties}><img src={`/avatars/${animal}.webp`} alt="" /></span>
);

export default function LandingPage({ L }: { L: Locale }) {
  const url = L === "en" ? `${CHAT_ORIGIN}/en` : CHAT_ORIGIN;
  const T = (k: string, v?: Record<string, string | number>) => t(L, `landing.${k}`, v);
  // chat 개별팩 가격과 크레딧은 plan-table 개별팩 표에서 읽는다(DB 표와 같은 값).
  const pack = SEED.appPacks.chat, fmt = new Intl.NumberFormat(L === "en" ? "en-US" : "ko-KR");
  const credits = L === "en" ? fmt.format(pack.monthly_credits) : `${pack.monthly_credits / 10000}만`;
  // 화면 캡처 이미지는 언어마다 따로 둔다(영어판은 public/landing/en)
  const shot = (n: string) => (L === "en" ? `/landing/en/${n}` : `/landing/${n}`);
  const wordmark = (cls: string) => <img className={cls} src="/brand/quiry-wordmark.svg" alt="quiry" />;
  const band = [["otter", "sky", -6], ["fox", "orange", 5], ["rabbit", "pink", -4], ["penguin", "blue", 7], ["panda", "yellow", -7], ["deer", "lime", 4], ["duck", "orange", -5], ["seal", "mint", 6], ["sparrow", "red", -3], ["giraffe", "green", 8]] as const;
  return (
    <div className="lp" lang={L} style={{ position: "relative" }}>
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [
        { "@type": "Organization", "@id": `${CHAT_ORIGIN}/#org`, name: "quiry", url: CHAT_ORIGIN, logo: `${CHAT_ORIGIN}/brand/quiry-app-icon-512.png` },
        { "@type": "FAQPage", mainEntity: FAQ.map((i) => ({ "@type": "Question", name: T(`faq.q${i}`), acceptedAnswer: { "@type": "Answer", text: T(`faq.a${i}`) } })) },
        { "@type": "SoftwareApplication", name: "quiry", url, inLanguage: L, description: t(L, "landing.meta.desc"), applicationCategory: "BusinessApplication", operatingSystem: "Web", publisher: { "@id": `${CHAT_ORIGIN}/#org` } },
      ] }} />
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <svg className="lead-thread" viewBox={`0 0 1440 ${THREAD_H}`} style={{ height: THREAD_H }} aria-hidden="true">
        <path className="base" d={CABLE} />
        <path className="live" d={CABLE} />
        <circle cx="1000" cy="2327" r="7" /><circle cx="440" cy="2447" r="7" /><circle cx="440" cy="2927" r="7" /><circle cx="1000" cy="3047" r="7" />
      </svg>
      <header className="hd">
        <div className="wrap">
          <a href="#" aria-label={T("nav.home")}>{wordmark("wm")}</a>
          <nav aria-label={T("nav.menu")}>
            <a href="#story">{T("nav.story")}</a>
            <a href="#install">{T("nav.install")}</a>
            <a href="#pricing">{T("nav.pricing")}</a>
            <a href="#faq">{T("nav.faq")}</a>
          </nav>
          <span className="sp" />
          <div className="acts">
            <a className="btn sm ghost" href="/login?next=/console">{T("nav.login")}</a>
            <OpenWidget spot="landing-header" className="btn sm">{T("nav.contact")}</OpenWidget>
          </div>
        </div>
      </header>

      <section className="hero" aria-labelledby="hero-t">
        <div className="deco" aria-hidden="true">
          {stk("fox", "orange", -6, { left: 132, top: 104, width: 112 })}
          <p className="bub me" style={{ left: 72, top: 400 }}><span className="who">{T("hero.b1.who")}</span>{T("hero.b1")}</p>
          {stk("penguin", "blue", 6, { right: 150, top: 96, width: 96 })}
          {stk("otter", "sky", -4, { right: 332, top: 388, width: 72 })}
          <p className="bub team" style={{ right: 72, top: 404 }}><span className="who">{T("hero.b2.who")}</span>{T("hero.b2")}</p>
        </div>
        <div className="wrap txt">
          <h1 id="hero-t"><span className="ln"><span className="li">{T("hero.t1")}</span></span><span className="ln"><span className="li hl">{T("hero.t2")}<span className="hl-thread" aria-hidden="true" /><span className="hl-knot" aria-hidden="true" /></span></span></h1>
          <p className="lead">{T("hero.lead")}</p>
          <div className="cta">
            <OpenWidget spot="landing-hero" className="btn">{T("nav.contact")}</OpenWidget>
            <a className="btn line" href="#install">{T("hero.code")}</a>
          </div>
        </div>
        <div className="wrap">
          <figure className="tile">
            <picture><source media="(max-width:960px)" srcSet={shot("console-m.webp")} /><img className="sc" src={shot("console.webp")} alt={T("hero.alt")} width={1123} height={690} loading="eager" /></picture>
          </figure>
        </div>
      </section>

      <section className="sec" id="story" aria-labelledby="story-t">
        <div className="wrap">
          <div className="head"><h2 id="story-t">{T("story.t1")}<br />{T("story.t2")}</h2></div>
          <div className="scenes">
            <svg className="thread" viewBox="0 0 1200 1680" preserveAspectRatio="none" aria-hidden="true">
              <path d="M880 480 C880 560 320 520 320 600 L320 1080 C320 1160 880 1120 880 1200" />
              <circle cx="880" cy="480" r="7" /><circle cx="320" cy="600" r="7" /><circle cx="320" cy="1080" r="7" /><circle cx="880" cy="1200" r="7" />
            </svg>

            <div className="scene">
              <div className="st">
                <span className="when"><b>1</b>{T("sc1.when")}</span>
                <h3>{T("sc1.t1")}<br />{T("sc1.t2")}</h3>
                <p>{T("sc1.desc")}</p>
              </div>
              <div className="pic" style={{ "--bg": "var(--c-yellow)" } as React.CSSProperties}>
                <img className="w1" src={shot("scene1.webp")} alt={T("sc1.alt")} width={800} height={750} />
                {stk("otter", "sky", -8, { left: 36, top: 32 })}
              </div>
            </div>

            <div className="scene rev">
              <div className="st">
                <span className="when"><b>2</b>{T("sc2.when")}</span>
                <h3>{T("sc2.t1")}<br />{T("sc2.t2")}</h3>
                <p>{T("sc2.desc")}</p>
              </div>
              <div className="pic" style={{ "--bg": "var(--c-pink)" } as React.CSSProperties}>
                <span className="mailbadge" aria-hidden="true">{T("sc2.badge")}</span>
                <img className="w2" src={shot("scene2-mail.webp")} alt={T("sc2.alt")} width={1200} height={1052} />
                <img className="smscard" src={shot("scene2-sms.webp")} alt={T("sc2.smsAlt")} width={848} height={382} />
                {stk("fox", "orange", 9, { right: 36, top: 32 })}
              </div>
            </div>

            <div className="scene">
              <div className="st">
                <span className="when"><b>3</b>{T("sc3.when")}</span>
                <h3>{T("sc3.t1")}<br />{T("sc3.t2")}</h3>
                <p>{T("sc3.desc")}</p>
              </div>
              <div className="pic" style={{ "--bg": "var(--c-mint)" } as React.CSSProperties}>
                <img className="w3" src={shot("scene3.webp")} alt={T("sc3.alt")} width={800} height={1400} />
                {stk("penguin", "blue", -6, { left: 18, bottom: 28 })}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="moments" aria-label={T("mo.label")}>
        {stk("panda", "yellow", -10, { right: 56, top: 20, width: 104 })}
        {stk("deer", "lime", 8, { right: 196, bottom: 72, width: 96 })}
        <div className="wrap">
          <ul>
            {[1, 2, 3, 4].map((i) => <li key={i}><span className="big">{T(`mo${i}.big`)}</span><span className="note">{T(`mo${i}.note`)}</span></li>)}
          </ul>
          <p className="end">{T("mo.end")}</p>
        </div>
      </section>

      <section className="sec install" id="install" aria-labelledby="install-t">
        <div className="wrap grid">
          <div className="txt">
            <span className="kick">{T("install.kick")}</span>
            <h2 id="install-t">{T("install.t1")}<br />{T("install.t2")}</h2>
            <p>{T("install.desc")}</p>
            <div className="ctabs" role="tablist" aria-label={T("install.tabs")}>
              <button type="button" role="tab" id="ct-ai" aria-selected="true" aria-controls="cp-ai">{T("install.tabAi")}</button>
              <button type="button" role="tab" id="ct-code" aria-selected="false" aria-controls="cp-code" tabIndex={-1}>{T("install.tabCode")}</button>
            </div>
            <div className="code prompt" id="cp-ai" role="tabpanel" aria-labelledby="ct-ai">
              <button type="button" className="copy" data-copy={T("install.copy")} data-done={T("install.copied")}>{T("install.copy")}</button>
              <span className="ln"><span className="k">quiry.me/docs</span>{T("install.prompt1")}<span className="s">my-team</span>{T("install.prompt2")}<span className="s">my-site</span>{T("install.prompt3")}</span>
            </div>
            <div className="code" id="cp-code" role="tabpanel" aria-labelledby="ct-code" hidden>
              <button type="button" className="copy" data-copy={T("install.copy")} data-done={T("install.copied")}>{T("install.copy")}</button>
              <span className="ln"><span className="k">&lt;script</span> src=<span className="s">&quot;https://quiry.me/core.js&quot;</span></span>
              <span className="ln">&nbsp;&nbsp;data-workspace=<span className="s">&quot;my-team&quot;</span> data-modules=<span className="s">&quot;chat&quot;</span></span>
              <span className="ln">&nbsp;&nbsp;data-widget=<span className="s">&quot;my-site&quot;</span> <span className="k">async&gt;&lt;/script&gt;</span></span>
            </div>
          </div>
          <div className="site" aria-label={T("site.label")}>
            <div className="greet">
              <div className="gh"><img src="/landing/proofer.png" alt="" /><span><b>{T("greet.name")}</b><span>{T("greet.status")}</span></span></div>
              <p className="gb">{T("greet.body")}</p>
              <span className="gbtn" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{T("greet.btn")}</span>
            </div>
            <div className="themes" aria-label={T("site.themes")}>
              {["var(--p)", "var(--th-green)", "var(--th-orange)", "var(--ink)"].map((c) => <span key={c} className="la sm" style={{ "--th": c } as React.CSSProperties}>{SYMBOL}</span>)}
            </div>
            <span className="la logo pin"><img src="/landing/proofer.png" alt="" /><span className="b">2</span></span>
          </div>
        </div>
      </section>

      <section className="sec ai" aria-labelledby="ai-t">
        <div className="wrap grid">
          <div className="txt">
            <h2 id="ai-t">{T("ai.t1")}<br />{T("ai.t2")}</h2>
            <p>{T("ai.desc")}</p>
            <p className="fine">{T("ai.fine")}</p>
          </div>
          <div className="talk" aria-label={T("ai.label")}>
            <p className="q">{T("ai.q")}</p>
            <p className="typing" aria-hidden="true"><span /><span /><span /></p>
            <div className="a">
              {T("ai.a.head")}
              <ol>
                {[1, 2].map((i) => <li key={i}><b>{T(`ai.a${i}.name`)}</b> {T(`ai.a${i}.body`)}<span className="src">{T(`ai.a${i}.src`)}</span></li>)}
              </ol>
            </div>
            <div className="draft"><b>{T("ai.draft.title")}</b>{T("ai.draft.body")}</div>
          </div>
        </div>
      </section>

      <section className="sec pricing" id="pricing" aria-labelledby="pricing-t">
        <div className="wrap">
          <div className="deco" aria-hidden="true">
            {stk("seal", "mint", -6, { left: 40, top: -8 })}
            {stk("rabbit", "pink", 7, { right: 56, top: 40 })}
            <span className="s3">{stk("fox", "orange", -4, { right: 190, top: -20, width: 56 })}</span>
          </div>
          <div className="head"><h2 id="pricing-t">{T("pricing.t1")}<br />{T("pricing.t2")}</h2><p>{lines(T("pricing.desc"))}</p></div>
          <div className="plans">
            <article className="plan">
              {stk("otter", "sky", -6, {})}
              <span className="nm">{T("pricing.free.name")}</span>
              <span className="pr num">{T("pricing.free.price")}</span>
              <span className="for">{T("pricing.free.for")}</span>
              <ul>
                <li>{CHECK}<span>{T("pricing.free.c1")}<small>{T("pricing.free.c1s")}</small></span></li>
                {[1, 2, 3, 4, 5].map((i) => <li key={i}>{CHECK}{T(`pricing.free.l${i}`)}</li>)}
              </ul>
              <CtaLink cta="start_free" spot="landing-pricing" className="btn line" href="/login?next=/console">{T("pricing.free.cta")}</CtaLink>
            </article>
            <article className="plan pro">
              <svg className="heart" viewBox="0 0 120 100" aria-hidden="true"><path d="M8 92 C26 98 44 92 58 80 C30 60 16 44 20 28 C24 12 46 8 58 26 C70 8 94 12 98 28 C102 44 86 60 58 80" /><circle cx="8" cy="92" r="6" /></svg>
              <span className="nm"><PackName app="chat" /></span>
              <span className="pr num">{T("pricing.biz.price", { n: fmt.format(pack.price_won) })}<small>{T("pricing.biz.unit")}</small></span>
              <span className="for">{T("pricing.biz.for")}</span>
              <ul>
                <li className="base">{CHECK}{T("pricing.biz.base")}</li>
                <li>{CHECK}<span>{T("pricing.biz.c1", { credits })}<small>{T("pricing.biz.c1s", { n: fmt.format(Math.floor(pack.monthly_credits / 9000) * 100) })}</small></span></li>
                {[1, 2].map((i) => <li key={i}>{CHECK}{T(`pricing.biz.l${i}`)}</li>)}
                <li>{CHECK}<span>{T("pricing.biz.sms")}<small>{T("pricing.biz.smss")}</small></span></li>
              </ul>
              {/* 결제 플래그가 꺼져 있는 동안 Business 시작은 도입 문의다 */}
              <OpenWidget spot="landing-pricing-business" className="btn">{T("pricing.biz.cta")}</OpenWidget>
              <a className="alt" href={`${DEFAULT_BASE_URL}/#pricing`}>{T("pricing.biz.alt")}</a>
            </article>
            <article className="plan ptn">
              <span className="nm">{T("pricing.partner.name")}</span>
              <span className="pr">{T("pricing.partner.price")}</span>
              <span className="for">{T("pricing.partner.for")}</span>
              <ul>
                <li className="base">{CHECK}{T("pricing.partner.base")}</li>
                {[1, 2, 3].map((i) => <li key={i}>{CHECK}{T(`pricing.partner.l${i}`)}</li>)}
              </ul>
              <OpenWidget spot="landing-pricing" className="btn">{T("pricing.partner.cta")}</OpenWidget>
            </article>
          </div>
          <div className="crs" role="group" aria-labelledby="crs-t">
            <h3 id="crs-t">{T("crs.title")}</h3>
            <p>{T("crs.note")}</p>
          </div>
        </div>
      </section>

      <section className="sec faq" id="faq" aria-labelledby="faq-t">
        <div className="wrap grid">
          <h2 id="faq-t">{T("faq.t1")}<br />{T("faq.t2")}</h2>
          <div>
            {FAQ.map((i) => <details key={i} open={i === 1}><summary>{T(`faq.q${i}`)}</summary><p>{T(`faq.a${i}`)}</p></details>)}
          </div>
        </div>
      </section>

      <section className="band" id="contact" aria-labelledby="band-t">
        <div className="row" aria-hidden="true">
          {band.map(([a, bg, r]) => <span key={a} className="stk" style={{ "--bg": `var(--c-${bg})`, "--r": `${r}deg` } as React.CSSProperties}><img src={`/avatars/${a}.webp`} alt="" /></span>)}
        </div>
        <div className="wrap">
          <h2 id="band-t">{T("band.t1")}<br />{T("band.t2")}</h2>
          <p>{T("band.desc")}</p>
          <div className="cta"><OpenWidget spot="landing-band" className="btn">{T("band.cta")}</OpenWidget></div>
        </div>
      </section>

      {L === "ko" && <FamilySection current="quiry" />}
      <SiteFooter L={L} line={false} switchTo links={L === "ko" ? [{ href: "https://link.quiry.me", label: "URL 단축" }] : undefined} />
      <LandingMotion />
    </div>
  );
}
