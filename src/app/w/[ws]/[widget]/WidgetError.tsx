"use client";
import type { ReactNode } from "react";
import { t, type Locale } from "@/lib/i18n";
import ErrorScene from "@/components/error/ErrorScene";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import "@/components/error/error.css";
import "@/styles/q-base.css";
import "./widget.css";

/** 위젯 오류 화면 3종(시안 WidgetErrorUnavailable, WidgetErrorLoad, WidgetErrorConvGone). 상태 코드, 서버, 원인은 쓰지 않는다.
 *  head: 위 줄. 없으면 quiry 워드마크(사이트를 알 수 없는 unavailable), 있으면 사이트 이름 줄(load, gone). */
export type WidgetErrorKind = "unavailable" | "load" | "gone";
const Close = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>;
const Retry = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>;

export default function WidgetErrorView({ kind, L, head, onClose, onRetry, onList, onNew }: {
  kind: WidgetErrorKind; L: Locale; head?: ReactNode; onClose: () => void; onRetry?: () => void; onList?: () => void; onNew?: () => void;
}) {
  const k = `widget.err.${kind}`;
  return (
    <div className="qw plain qw-errwrap">
      {!head && <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME) }} />}
      <header className="qw-top">
        {head ?? <img src="/brand/quiry-wordmark.svg" alt="quiry" style={{ display: "block", height: 24, width: "auto" }} />}
        <button type="button" className="qw-icon" aria-label={t(L, "widget.home.closeWidget")} onClick={onClose}>{Close}</button>
      </header>
      <main className="qw-err">
        <ErrorScene scene={kind === "load" ? "tangle" : "cut"} size="widget" />
        <h1>{t(L, `${k}.title`)}</h1>
        <p>{t(L, `${k}.body`)}</p>
        <div className="acts">
          {kind === "unavailable" && <button type="button" className="qw-btn line" onClick={onClose}>{t(L, "common.close")}</button>}
          {kind === "load" && <button type="button" className="qw-btn" onClick={onRetry}>{Retry}{t(L, "widget.error.reload")}</button>}
          {kind === "gone" && <>
            <button type="button" className="qw-btn" onClick={onList}>{t(L, "widget.err.gone.list")}</button>
            <button type="button" className="qw-btn line" onClick={onNew}>{t(L, "widget.home.newConversation")}</button>
          </>}
        </div>
      </main>
      <a className="qw-powered" href="https://quiry.me/?utm_source=widget&utm_medium=footer" target="_blank" rel="noopener">
        <span><img src="/brand/quiry-wordmark.svg" alt="quiry" height={20} className="wm" /> <span className="cta">{t(L, "widget.home.poweredBy")}</span></span>
      </a>
    </div>
  );
}

/** 서버가 사이트를 못 찾았거나 허용하지 않은 도메인일 때 page.tsx 가 그리는 화면. 닫기는 로더(w.js)가 받는 close 메시지 */
export function WidgetUnavailable({ locale }: { locale: Locale }) {
  return <WidgetErrorView kind="unavailable" L={locale} onClose={() => { if (window.parent !== window) window.parent.postMessage({ quiry: true, type: "close" }, "*"); else window.close(); }} />;
}
