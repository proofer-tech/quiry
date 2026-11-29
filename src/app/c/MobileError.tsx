"use client";
import { useEffect, useState } from "react";
import { isLocale, pickLocale, t, type Locale } from "@/lib/i18n";
import ErrorScene from "@/components/error/ErrorScene";
import "@/components/error/error.css";
import "./c-error.css";

/** 고객 앱 오류 화면(시안 MobileErrorServiceGone, MobileErrorOffline). 상태 코드, 서버, 원인은 쓰지 않는다.
 *  다시 시도는 앵커다: 서비스 워커가 내놓은 화면은 스크립트 없이 뜨므로 같은 주소로 다시 탐색하게 한다.
 *  server 는 /c 아래 예기치 않은 오류용이고 문구는 웹 오류 화면과 같다 */
export default function MobileError({ kind, reset }: { kind: "gone" | "offline" | "server"; reset?: () => void }) {
  const [L, setL] = useState<Locale>("ko");
  useEffect(() => {
    const c = document.cookie.match(/(?:^|; )q_locale=(\w+)/)?.[1];
    setL(isLocale(c) ? c : pickLocale(navigator.language));
  }, []);
  const key = kind === "server" ? "error.server" : `error.mobile.${kind}`;
  const title = t(L, `${key}.title`).split("\n");
  return (
    <div className="er qs" lang={L}>
      <header className="qs-top"><a href="/c" aria-label="quiry"><img src="/brand/quiry-wordmark.svg" alt="quiry" /></a></header>
      <main className="qs-err">
        <ErrorScene scene={kind === "gone" ? "cut" : kind === "offline" ? "apart" : "tangle"} size="app" />
        <h1>{title.map((l, i) => <span key={i}>{i > 0 && <br />}{l}</span>)}</h1>
        <p>{t(L, `${key}.body`)}</p>
      </main>
      <div className="qs-acts">
        {kind === "gone"
          ? <a className="qs-btn" href="/c">{t(L, "error.mobile.gone.cta")}</a>
          : <a className="qs-btn" href="" onClick={reset ? (e) => { e.preventDefault(); reset(); } : undefined}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>
              {t(L, "error.retry")}
            </a>}
      </div>
    </div>
  );
}
