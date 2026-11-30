import type { Metadata } from "next";
import { t, type Locale } from "@/lib/i18n";
import { privacyOn, termsOn } from "@/lib/legal";
import { shareMeta } from "@/lib/seo";
import { JsonLd } from "@/components/JsonLd";
import { DEFAULT_BASE_URL } from "@/lib/base-url";
import OpenWidget from "../OpenWidget";
import "./channeltalk.css";

// 시안 design/snapshot/boards/ChannelTalkMigrate.dc.html 을 옮긴 화면. ko 와 en 이 이 컴포넌트를 같이 쓴다.
const stk = (animal: string, bg: string, r: number, style?: React.CSSProperties) => (
  <span className="stk" style={{ "--bg": `var(--c-${bg})`, "--r": `${r}deg`, ...style } as React.CSSProperties}><img src={`/avatars/${animal}.webp`} alt="" /></span>
);
const orn = (cord: React.ReactNode, sticker: React.ReactNode) => <div className="orn" aria-hidden="true"><svg className="cord" viewBox="0 0 260 150" aria-hidden="true">{cord}</svg>{sticker}</div>;
const CALLS = [["ChannelIO('showMessenger')", "Quiry.open()"], ["ChannelIO('openChat')", "Quiry.open({ spot })"], ["memberId, memberHash", "Quiry.identify({ id, hash })"], ["ChannelIO('onBadgeChanged')", "Quiry.onUnread()"], ["hideChannelButtonOnBoot", 'data-launcher="false"']];

// 공유 미리보기는 랜딩과 같고 제목과 설명만 이 페이지 것이다.
export function meta(L: "ko" | "en", url: string): Metadata {
  const title = t(L, "ct.meta.title"), description = t(L, "ct.meta.desc");
  return {
    title, description,
    alternates: { canonical: url, languages: { ko: "https://quiry.me/channeltalk", en: "https://quiry.me/en/channeltalk" } },
    robots: { index: true, follow: true },
    ...shareMeta(L, title, description, url),
  };
}

export function ChannelTalkPage({ L }: { L: Locale }) {
  const T = (k: string) => t(L, `ct.${k}`);
  const home = L === "en" ? "/en" : "/", path = L === "en" ? "/en/channeltalk" : "/channeltalk";
  const docs = L === "en" ? "/en/docs" : "/docs";
  const manual = `${docs}/from-channeltalk`;
  const mapHead = <thead><tr><th scope="col">{T("map.h1")}</th><th scope="col">{T("map.h2")}</th><th scope="col">{T("map.h3")}</th></tr></thead>;
  const wm = (cls: string) => <img className={cls} src="/brand/quiry-wordmark.svg" alt="quiry" />;
  const row = [["otter", "sky", -6], ["fox", "orange", 5], ["rabbit", "pink", -4], ["penguin", "blue", 7], ["panda", "yellow", -7]] as const;
  return (
    <div className="ct" lang={L}>
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [
        { "@type": "WebPage", name: T("meta.title"), description: T("meta.desc"), url: DEFAULT_BASE_URL + path, inLanguage: L },
        { "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: "quiry", item: DEFAULT_BASE_URL + home },
          { "@type": "ListItem", position: 2, name: T("meta.title"), item: DEFAULT_BASE_URL + path },
        ] },
        { "@type": "FAQPage", mainEntity: [1, 2, 3, 4, 5].map((i) => ({ "@type": "Question", name: T(`faq.q${i}`), acceptedAnswer: { "@type": "Answer", text: T(`faq.a${i}`) } })) },
      ] }} />
      <header className="hd">
        <div className="wrap">
          <a href={L === "en" ? "/en" : "/"} aria-label={T("nav.home")}>{wm("wm")}</a>
          <nav aria-label={T("nav.menu")}>
            <a href="#case">{T("nav.case")}</a>
            <a href="#steps">{T("nav.steps")}</a>
            <a href="#code">{T("nav.code")}</a>
            <a href="#faq">{T("nav.faq")}</a>
          </nav>
          <span className="sp" />
          <a className="btn sm ghost" href={manual}>{T("nav.manual")}</a>
          <OpenWidget spot="channeltalk-header" className="btn sm">{T("nav.contact")}</OpenWidget>
        </div>
      </header>

      <section className="hero" aria-labelledby="ct-t">
        <svg className="cord" viewBox="0 0 1440 640" preserveAspectRatio="none" aria-hidden="true"><path d="M172 206 C140 270 96 300 120 350 C134 380 170 384 190 392" /><path d="M1268 168 C1330 230 1344 300 1290 340 C1262 362 1252 392 1262 414" /><circle cx="190" cy="392" r="7" /><circle cx="1262" cy="414" r="7" /></svg>
        <div className="deco" aria-hidden="true">
          {stk("fox", "orange", -6, { left: 120, top: 150, width: 104 })}
          {stk("penguin", "blue", 6, { right: 140, top: 120, width: 88 })}
          {stk("otter", "sky", -4, { right: 300, top: 330, width: 64 })}
          <p className="bub me" style={{ left: 84, top: 402 }}><span className="who">{T("hero.b1.who")}</span>{T("hero.b1")}</p>
          <p className="bub team" style={{ right: 72, top: 424 }}><span className="who">{T("hero.b2.who")}</span>{T("hero.b2")}</p>
        </div>
        <div className="wrap">
          <span className="eyebrow"><span className="from">{T("hero.from")}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>{T("hero.to")}</span>
          <h1 id="ct-t">{T("hero.t1")}<br /><span className="hl">{T("hero.t2")}<svg className="ul" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 C18 2 34 9 52 5 S84 2 100 5" /></svg><span className="knot" aria-hidden="true" /></span></h1>
          <p className="lead">{T("hero.lead")}</p>
          <div className="cta">
            <OpenWidget spot="channeltalk-hero" className="btn">{T("hero.cta")}</OpenWidget>
            <a className="btn line" href="#steps">{T("hero.steps")}</a>
          </div>
        </div>
      </section>

      <section className="sec alt diff" id="diff" aria-labelledby="diff-t">
        <div className="wrap">
          {orn(<><path d="M14 118 C64 146 104 92 146 100 C174 105 186 86 194 66" /><g transform="translate(200 58) scale(.85)"><path d="M0 0 C-10 -22 -46 -26 -44 -4 C-42 14 -16 10 0 0" /><path d="M0 0 C10 -22 46 -26 44 -4 C42 14 16 10 0 0" /><path d="M2 2 C8 18 18 34 28 48" /><circle cx="0" cy="0" r="6" /></g></>, null)}
          <div className="sh">
            <span className="k">{T("diff.k")}</span>
            <h2 id="diff-t">{T("diff.t1")}<br />{T("diff.t2")}</h2>
          </div>
          <div className="grid">
            {([["panda", "yellow", -5], ["otter", "sky", 4], ["seal", "green", 6], ["rabbit", "pink", -4]] as const).map(([a, bg, r], i) => (
              <div className="it" key={a}>{stk(a, bg, r)}<div><span className="big">{T(`diff.${i + 1}.k`)}</span><h3>{T(`diff.${i + 1}.t`)}</h3><p>{T(`diff.${i + 1}.p`)}</p></div></div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" id="case" aria-labelledby="case-t">
        <div className="wrap">
          {orn(<><path d="M200 70 C176 112 120 124 96 100 C72 76 52 96 30 120" /><circle cx="30" cy="120" r="6" /></>, stk("giraffe", "green", -6, { left: 176, top: 8 }))}
          <div className="sh">
            <span className="k">{T("case.k")}</span>
            <h2 id="case-t">{T("case.t")}</h2>
            <p>{T("case.desc")}</p>
          </div>
          <div className="case">
            {([["yellow", "344KB", "2.4KB"], ["blue", T("case.n16"), T("case.n1")], ["green", "150ms", "20ms"]] as const).map(([bg, from, to], i) => (
              <div className="stat" key={bg} style={{ "--bg": `var(--c-${bg})` } as React.CSSProperties}>
                <span className="v num"><s>{from}</s><span className="ar">→</span>{to}</span>
                <p>{T(`case.s${i + 1}`)}</p>
              </div>
            ))}
          </div>
          <p className="src">{T("case.src")}</p>
          <ol className="tl"><svg className="cord" viewBox="0 0 1000 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 C80 2 160 18 240 10 S400 2 480 10 S640 18 720 10 S880 2 1000 10" /></svg>
            {[1, 2, 3].map((i) => <li key={i}><time>{T(`tl.${i}.d`)}</time><b>{T(`tl.${i}.t`)}</b><p>{T(`tl.${i}.p`)}</p></li>)}
          </ol>
        </div>
      </section>

      <section className="sec alt" id="steps" aria-labelledby="steps-t">
        <div className="wrap">
          {orn(<><path d="M222 44 C250 90 210 128 160 118 C110 108 96 70 40 84" /><circle cx="40" cy="84" r="6" /></>, stk("panda", "yellow", 6, { left: 176, top: 6 }))}
          <div className="sh">
            <span className="k">{T("steps.k")}</span>
            <h2 id="steps-t">{T("steps.t")}</h2>
          </div>
          <div className="steps"><svg className="cord" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30 C120 0 200 60 333 30 S540 0 667 30 S880 60 1000 30" /></svg>
            {([["blue", 1], ["yellow", 2], ["green", 3], ["yellow", 4]] as const).map(([bg, i]) => (
              <div className="step" key={i}><span className="n num">{i}</span><h3>{T(`step.${i}.t`)}</h3><p>{T(`step.${i}.p`)}</p><span className="who" style={{ "--bg": `var(--c-${bg})` } as React.CSSProperties}><b>{T(`step.${i}.w`)}</b></span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" id="code" aria-labelledby="code-t">
        <div className="wrap">
          {orn(<><path d="M40 40 C30 90 80 130 140 110 S220 80 230 130" /><circle cx="230" cy="130" r="6" /></>, stk("deer", "green", -5, { left: 8, top: 4 }))}
          <div className="sh">
            <span className="k">{T("code.k")}</span>
            <h2 id="code-t">{T("code.t1")}<br />{T("code.t2")}</h2>
          </div>
          <div className="swap">
            <div className="code" role="group" aria-label={T("code.del.label")}><span className="cap">{T("code.del.cap")}</span>{["ChannelIO('boot', {", "  pluginKey: '…',", "  memberId: user.id,", "  memberHash: hash,", "});", "ChannelIO('showMessenger');"].map((l) => <span key={l} className="ln d">{l}</span>)}<span className="ln"> </span></div>
            <span className="arr" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg></span>
            <div className="code" role="group" aria-label={T("code.add.label")}><span className="cap">{T("code.add.cap")}</span>
              <span className="ln">&lt;script src=<span className="s">&quot;https://quiry.me/w.js&quot;</span></span>
              <span className="ln">  data-workspace=<span className="s">&quot;my-team&quot;</span></span>
              <span className="ln">  data-widget=<span className="s">&quot;my-site&quot;</span> async&gt;&lt;/script&gt;</span>
              <span className="ln c">{T("code.add.c")}</span>
              <span className="ln">Quiry.identify({"{ id, email, name, hash }"});</span>
              <span className="ln">Quiry.open({"{ spot: "}<span className="s">&quot;{T("code.add.spot")}&quot;</span>{" }"});</span>
            </div>
          </div>
          <table className="map">
            {mapHead}
            <tbody>
              {CALLS.map(([a, b], i) => <tr key={a}><td><code>{a}</code></td><td><code>{b}</code></td><td>{T(`call.${i + 1}.n`)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sec alt" aria-labelledby="what-t">
        <div className="wrap">
          {orn(<><path d="M210 70 C170 40 120 60 120 96 C120 130 70 140 30 120" /><circle cx="30" cy="120" r="6" /></>, stk("rabbit", "pink", 4, { left: 180, top: 30 }))}
          <div className="sh">
            <span className="k">{T("what.k")}</span>
            <h2 id="what-t">{T("what.t1")}</h2>
          </div>
          <table className="map">
            {mapHead}
            <tbody>
              {[1, 2, 3, 4, 5, 6].map((i) => <tr key={i} className={i === 6 ? "no" : undefined}><td>{T(`what.${i}.a`)}</td><td>{T(`what.${i}.b`)}</td><td>{T(`what.${i}.c`)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sec faq" id="faq" aria-labelledby="faq-t">
        <div className="wrap grid">
          <div><h2 id="faq-t">{T("faq.t")}</h2>{orn(<><path d="M40 36 C20 80 60 120 110 110 S190 70 200 120" /><circle cx="200" cy="120" r="6" /></>, stk("seal", "sky", -6, { left: 4, top: 0 }))}</div>
          <div>
            {[1, 2, 3, 4, 5].map((i) => <details key={i} open={i === 1}><summary>{T(`faq.q${i}`)}</summary><p>{T(`faq.a${i}`)}</p></details>)}
          </div>
        </div>
      </section>

      <section className="end" aria-labelledby="end-t">
        <div className="row" aria-hidden="true">
          {row.map(([a, bg, r]) => <span key={a} className="stk" style={{ "--bg": `var(--c-${bg})`, "--r": `${r}deg` } as React.CSSProperties}><img src={`/avatars/${a}.webp`} alt="" /></span>)}
        </div>
        <div className="wrap">
          <h2 id="end-t">{T("end.t1")}<br />{T("end.t2")}</h2>
          <p>{T("end.p1")}<br />{T("end.p2")}</p>
          <div className="cta"><OpenWidget spot="channeltalk-band" className="btn">{T("hero.cta")}</OpenWidget><a className="btn line" href={manual}>{T("end.manual")}</a></div>
        </div>
      </section>

      <footer className="ft">
        <div className="wrap">
          <div>
            {wm("wm")}
            <div className="co">{t(L, "landing.foot.co")} · {t(L, "landing.foot.ceo")} · {t(L, "landing.foot.biz")}<br />{t(L, "landing.foot.addr")}</div>
          </div>
          <nav aria-label={T("foot.menu")}>
            <a href={docs}>{t(L, "landing.foot.docs")}</a>
            {termsOn() && <a href="/terms">{t(L, "legal.doc.terms")}</a>}
            {privacyOn() && <a href="/privacy">{t(L, "legal.doc.privacy")}</a>}
          </nav>
        </div>
      </footer>
    </div>
  );
}
