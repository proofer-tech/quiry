"use client";
import { useEffect, useState } from "react";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import { isLocale, pickLocale, t, type Locale } from "@/lib/i18n";
import { privacyOn, termsOn } from "@/lib/legal";
import ErrorScene from "./ErrorScene";
import "./error.css";

/** 오류 화면 한 장(시안 ErrorNotFound, ErrorServer). 상태 코드, 서버, 원인은 쓰지 않는다.
 *  locale 은 서버가 알면 넘기고(not-found), 모르면 q_locale 쿠키와 브라우저 언어에서 마운트 뒤에 고른다(error, global-error) */
export default function ErrorScreen({ kind, locale, reset }: { kind: "notFound" | "server"; locale?: Locale; reset?: () => void }) {
  const [L, setL] = useState<Locale>(locale ?? "ko");
  useEffect(() => {
    if (locale) return;
    const c = document.cookie.match(/(?:^|; )q_locale=(\w+)/)?.[1];
    setL(isLocale(c) ? c : pickLocale(navigator.language));
  }, [locale]);
  const nf = kind === "notFound";
  return (
    <div className="er" lang={L}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <header className="er-top"><a href="/" aria-label={t(L, "landing.nav.home")}><img src="/brand/quiry-wordmark.svg" alt="quiry" /></a></header>
      <main className="er-main"><div className="er-box">
        <ErrorScene scene={nf ? "cut" : "tangle"} />
        <h1>{t(L, nf ? "error.notFound.title" : "error.server.title")}</h1>
        <p>{t(L, nf ? "error.notFound.body" : "error.server.body")}</p>
        <div className="er-acts">
          {nf ? <>
            <a className="btn" href="/">{t(L, "error.home")}</a>
            <a className="btn line" href="/console">{t(L, "error.openConsole")}</a>
          </> : <>
            <button type="button" className="btn" onClick={() => (reset ? reset() : location.reload())}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>
              {t(L, "error.retry")}
            </button>
            <a className="btn line" href="/">{t(L, "error.home")}</a>
          </>}
        </div>
      </div></main>
      <footer className="er-foot">
        {termsOn() && <a href="/terms">{t(L, "legal.doc.terms")}</a>}
        {privacyOn() && <a href="/privacy">{t(L, "legal.doc.privacy")}</a>}
        <span>{t(L, "error.copyright")}</span>
      </footer>
    </div>
  );
}
