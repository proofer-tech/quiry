import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { isLocale, t, type Locale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import OpenWidget from "./OpenWidget";
import "./landing.css";

async function pickLocale(): Promise<Locale> {
  const c = (await cookies()).get("q_locale")?.value;
  return isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
}

export async function generateMetadata(): Promise<Metadata> {
  const L = await pickLocale();
  return {
    title: t(L, "landing.meta.title"),
    description: t(L, "landing.meta.desc"),
    alternates: { canonical: "https://quiry.me" },
    robots: { index: true, follow: true },
    openGraph: { title: t(L, "landing.meta.title"), description: t(L, "landing.meta.desc"), url: "https://quiry.me", siteName: "quiry", images: [{ url: "/og.png", width: 1280, height: 640 }] },
    twitter: { card: "summary_large_image", images: ["/og.png"] },
  };
}

const MAIL = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>;
const CHECK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>;

export default async function Home() {
  const L = await pickLocale();
  const T = (k: string) => t(L, `landing.${k}`);
  const wordmark = (cls: string) => <img className={cls} src="/brand/quiry-wordmark.svg" alt="quiry" />;
  const list = (keys: string[]) => <ul>{keys.map((k) => <li key={k}>{CHECK}{T(k)}</li>)}</ul>;
  const rows = [1, 2, 3, 4].map((i) => ({ name: T(`vis.n${i}`), site: ["proofer.tech", "blog", "pofol", "proofer.tech"][i - 1], time: T(`vis.t${i}`), pv: T(`vis.p${i}`) }));
  const sites = ["proofer.tech", "ax.proofer.tech", "blog.proofer.tech", "sism.proofer.tech", "hravengers.co.kr", "pofol.works", "with CTO", "quiry.me"];
  const channels = [
    { icon: <span className="lg2">{MAIL}</span>, name: T("ch.mail"), sub: T("ch.mailSub"), on: true },
    { icon: <span className="lg2"><img src="/brands/slack.png" alt="" /></span>, name: "Slack", sub: T("ch.slackSub"), on: true },
    { icon: <span className="lg2"><img src="/brands/discord.svg" alt="" /></span>, name: "Discord", sub: T("ch.newSub"), on: false },
    { icon: <span className="lg2"><img src="/brands/teams.png" alt="" /></span>, name: "Microsoft Teams", sub: T("ch.newSub"), on: false },
    { icon: <span className="lg2"><img src="/brands/google-chat.png" alt="" /></span>, name: "Google Chat", sub: T("ch.newSub"), on: false },
  ];
  return (
    <div className="lp" lang={L}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <header className="hd">
        <div className="wrap">
          <a href="/" aria-label={T("nav.home")}>{wordmark("wm")}</a>
          <nav aria-label={T("nav.menu")}>
            <a href="#features">{T("nav.why")}</a>
            <a href="#how">{T("nav.how")}</a>
            <a href="#faq">{T("nav.faq")}</a>
          </nav>
          <span className="sp" />
          <div className="acts">
            <a className="btn line sm" href="/login">{T("nav.login")}</a>
            <OpenWidget spot="landing-header" className="btn sm">{T("nav.contact")}</OpenWidget>
          </div>
        </div>
      </header>

      <section className="hero">
        <div className="wrap">
          <div>
            <span className="eyebrow">{T("hero.eyebrow")}</span>
            <h1>{T("hero.title1")}<br /><span className="ac">{T("hero.accent")}</span>{L === "en" && <> {T("hero.title2")}</>}</h1>
            <p className="lead">{T("hero.lead")}</p>
            <div className="cta">
              <OpenWidget spot="landing-hero" className="btn">{T("hero.ctaTry")}</OpenWidget>
              <a className="btn line" href="#how">{T("hero.ctaHow")}</a>
            </div>
            <p className="note">{T("hero.note")}</p>
          </div>
          <div className="vis" aria-hidden="true">
            <div className="con">
              <div className="bar"><b>{T("vis.inbox")}</b> {T("vis.mine")}<span className="n">3</span></div>
              {rows.map((r, i) => (
                <div key={i} className={i === 0 ? "row on" : "row"}>
                  <span className="av">{[...r.name][0]}</span>
                  <span className="who"><span className="t"><b>{r.name}</b>{r.site}<span>{r.time}</span></span><span className="pv">{r.pv}</span></span>
                </div>
              ))}
            </div>
            <div className="wd">
              <div className="top"><span className="lg">{T("vis.wdLogo")}</span><span className="nm"><b>{T("vis.wdName")}</b><span><span className="dot" />{T("vis.wdStatus")}</span></span></div>
              <div className="th">
                <div className="msg me"><div><div className="bb">{T("vis.wdMe")}</div></div></div>
                <div className="msg"><span className="av sm" style={{ background: "#C7E6F8" }}><img src="/landing/agent.webp" alt="" /></span><div><div className="m">{T("vis.wdAgent")}</div><div className="bb">{T("vis.wdReply")}</div></div></div>
              </div>
              <div className="cmp">{T("vis.wdInput")}<span className="s"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 14-7-4 14-3-6z" /></svg></span></div>
            </div>
            <div className="mail"><span className="ic">{MAIL}</span><span><b>{T("vis.mailTitle")}</b><span>{T("vis.mailSub")}</span></span></div>
            <span className="launch"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M 19.3 8.6 L 19.3 16.2 L 15.4 16.2 L 15.4 15.3 C 14.3 15.9 13.1 16.2 11.8 16.2 C 7.6 16.2 4.3 12.8 4.3 8.6 C 4.3 4.3 7.6 0.9 11.8 0.9 C 15.9 0.9 19.3 4.3 19.3 8.6 Z M 15.4 8.6 C 15.4 5.6 13.8 3.2 11.8 3.2 C 9.8 3.2 8.2 5.6 8.2 8.6 C 8.2 11.5 9.8 13.9 11.8 13.9 C 13.8 13.9 15.4 11.5 15.4 8.6 Z M 19.7 20.7 C 19.7 21.9 18.6 23 17.3 23 C 16 23 15 21.9 15 20.7 C 15 19.4 16 18.3 17.3 18.3 C 18.6 18.3 19.7 19.4 19.7 20.7 Z" /></svg></span>
          </div>
        </div>
      </section>

      <section className="proof" aria-label={T("proof.label")}>
        <div className="wrap">
          <p>{T("proof.title")}</p>
          <ul>{sites.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <span className="kick">{T("pain.kick")}</span>
          <h2>{T("pain.title1")}<br />{T("pain.title2")}</h2>
          <div className="pains">
            {[1, 2, 3].map((i) => <div key={i} className="pain"><b>{T(`pain.p${i}.title`)}</b><p>{T(`pain.p${i}.desc`)}</p></div>)}
          </div>
        </div>
      </section>

      <section className="sec alt" id="features">
        <div className="wrap">
          <span className="kick">{T("why.kick")}</span>
          <h2>{T("why.title")}</h2>

          <div className="feat">
            <div className="tx"><h3>{T("f1.title")}</h3><p>{T("f1.desc")}</p>{list(["f1.li1", "f1.li2"])}</div>
            <div className="card pad">
              {channels.map((c) => (
                <div key={c.name} className="ch">{c.icon}<span><b>{c.name}</b><span>{c.sub}</span></span><span className={c.on ? "sw" : "sw off"} /></div>
              ))}
            </div>
          </div>

          <div className="feat rev">
            <div className="tx"><h3>{T("f2.title")}</h3><p>{T("f2.desc")}</p>{list(["f2.li1", "f2.li2"])}</div>
            <div className="card pad">
              <div className="chips"><span className="chip on">{T("mock.chip1")}</span><span className="chip">{T("mock.chip2")}</span><span className="chip">{T("mock.chip3")}</span><span className="chip">{T("mock.chip4")}</span></div>
              <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="msg"><span className="av sm">{[...T("vis.n1")][0]}</span><div><div className="m">{T("mock.who")}</div><div className="bb">{T("mock.q")}</div></div></div>
                <div className="msg" style={{ alignSelf: "stretch", maxWidth: "100%" }}><div style={{ flex: 1 }}><div className="m">{T("mock.memoLabel")}</div><div className="bb" style={{ background: "#FFF8E1", boxShadow: "inset 0 0 0 1px #F5E3A3" }}>{T("mock.memo")}</div></div></div>
                <div className="msg me"><div><div className="bb">{T("mock.a")}</div></div></div>
              </div>
            </div>
          </div>

          <div className="feat" id="mcp">
            <div className="tx"><h3>{T("f3.title")}</h3><p>{T("f3.desc")}</p>{list(["f3.li1", "f3.li2"])}</div>
            <div className="card">
              <div className="term"><span className="c">{T("f3.term")}</span>{"\n"}<span className="k">claude</span> mcp add --transport http quiry \{"\n  "}<span className="s">https://quiry.me/api/mcp</span> \{"\n  "}--header <span className="s">&quot;Authorization: Bearer {T("f3.token")}&quot;</span><span className="ai">{T("f3.ask")}</span></div>
            </div>
          </div>
        </div>
      </section>

      <section className="sec" id="how">
        <div className="wrap">
          <span className="kick">{T("how.kick")}</span>
          <h2>{T("how.title")}</h2>
          <div className="steps">
            <div className="step"><span className="no">1</span><h3>{T("how.s1.title")}</h3><p>{T("how.s1.desc")}</p></div>
            <div className="step"><span className="no">2</span><h3>{T("how.s2.title")}</h3><p>{T("how.s2.desc")}</p>
              <div className="code"><span className="k">&lt;script</span> src=<span className="s">&quot;https://quiry.me/w.js&quot;</span>{"\n  "}data-workspace=<span className="s">&quot;my-team&quot;</span>{"\n  "}data-widget=<span className="s">&quot;my-site&quot;</span> async<span className="k">&gt;&lt;/script&gt;</span></div>
            </div>
            <div className="step"><span className="no">3</span><h3>{T("how.s3.title")}</h3><p>{T("how.s3.desc")}</p></div>
          </div>
        </div>
      </section>

      <section className="sec alt" id="faq">
        <div className="wrap faqw">
          <div><span className="kick">{T("faq.kick")}</span><h2>{T("faq.title")}</h2></div>
          <div className="faq">
            {[1, 2, 3, 4, 5].map((i) => <details key={i} open={i === 1}><summary>{T(`faq.q${i}`)}</summary><p>{T(`faq.a${i}`)}</p></details>)}
          </div>
        </div>
      </section>

      <section className="band" id="contact">
        <div className="wrap">
          <div><h2>{T("band.title")}</h2><p>{T("band.desc")}</p></div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <OpenWidget spot="landing-band" className="btn">{T("band.chat")}</OpenWidget>
            <a className="btn line" href="/login">{T("nav.login")}</a>
          </div>
        </div>
      </section>

      <footer className="ft">
        <div className="wrap">
          <div>{wordmark("wm")}<div className="co">{T("foot.co1")}<br />{T("foot.co2")}</div></div>
          <nav aria-label={T("foot.menu")}><a href="https://proofer.tech">proofer.tech</a></nav>
        </div>
      </footer>
    </div>
  );
}
