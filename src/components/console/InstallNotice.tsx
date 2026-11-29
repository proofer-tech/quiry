"use client";

import { useEffect, useState } from "react";
import { usePushSubscribe } from "@/hooks/usePushSubscribe";
import { useEscape } from "@/hooks/useEscape";
import { t as tr, type Locale } from "@/lib/i18n";
import Icon from "./Icon";

type InstallEvt = Event & { prompt: () => Promise<unknown> };
const HIDE_MS = 7 * 86_400_000;
const hidden = (k: string) => { const v = Number(localStorage.getItem(k)); return v > 0 && Date.now() - v < HIDE_MS; };

// 받은 문의 목록 위 안내: 휴대폰 브라우저에는 설치, 설치한 앱에는 알림 켜기. 닫으면 7일 동안 숨긴다(localStorage).
export default function InstallNotice({ ws, locale, vapidPublicKey }: { ws: string; locale: Locale; vapidPublicKey: string | null }) {
  const t = (k: string) => tr(locale, k);
  const push = usePushSubscribe(ws, vapidPublicKey, locale);
  const [kind, setKind] = useState<"install" | "push" | null>(null);
  const [ios, setIos] = useState(false);
  const [evt, setEvt] = useState<InstallEvt | null>(null);
  const [sheet, setSheet] = useState(false);
  useEscape(() => setSheet(false), sheet);

  useEffect(() => {
    const phone = /iPhone|Android.+Mobile/.test(navigator.userAgent);
    const isIos = /iPhone/.test(navigator.userAgent);
    setIos(isIos);
    if (!phone) return;
    if (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) {
      if ("Notification" in window && Notification.permission === "default" && !hidden("q_push_notice")) setKind("push");
      return;
    }
    if (hidden("q_install_notice")) return;
    if (isIos) { setKind("install"); return; }
    const on = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvt); setKind("install"); };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);

  const dismiss = (k: string) => { localStorage.setItem(k, String(Date.now())); setKind(null); };

  if (kind === "push" && push.state === "off") return (
    <div className="q-notice" role="status">
      <Icon name="bell" />
      <div className="q-notice-body">
        <b>{t("console.inbox.install.pushTitle")}</b>
        <p>{t("console.inbox.install.pushBody")}</p>
        <div className="q-notice-acts">
          <button type="button" className="q-btn" onClick={push.subscribe}>{t("console.inbox.install.pushOn")}</button>
          <button type="button" className="q-btn ghost" onClick={() => dismiss("q_push_notice")}>{t("console.inbox.install.later")}</button>
        </div>
        {push.err && <p className="q-err" role="alert">{push.err}</p>}
      </div>
    </div>
  );
  if (kind !== "install") return null;
  return (
    <>
      <div className="q-notice" role="status">
        <Icon name="phone" />
        <div className="q-notice-body">
          <b>{t("console.inbox.install.title")}</b>
          <p>{t("console.inbox.install.body")}</p>
          <div className="q-notice-acts">
            <button type="button" className="q-btn" onClick={() => { if (evt) { evt.prompt(); } else if (ios) setSheet(true); }}>{t("console.inbox.install.how")}</button>
          </div>
        </div>
        <button type="button" className="q-icon-btn" aria-label={t("console.inbox.install.dismiss")} onClick={() => dismiss("q_install_notice")}><Icon name="x" /></button>
      </div>
      {sheet && (
        <>
          <div className="q-scrim" onClick={() => setSheet(false)} aria-hidden="true" />
          <section className="q-dialog" role="dialog" aria-modal="true" aria-labelledby="install-title">
            <span className="q-dialog-grab" aria-hidden="true" />
            <header className="q-dialog-head"><h2 id="install-title">{t("console.inbox.install.dialogTitle")}</h2><button type="button" className="q-icon-btn" aria-label={t("common.close")} onClick={() => setSheet(false)}><Icon name="x" /></button></header>
            <p className="q-muted">{t("console.inbox.install.dialogLead")}</p>
            <ol className="q-steps">
              <li><span className="q-step-n">1</span><div><b>{t("console.inbox.install.step1")}</b><small><Icon name="share" />{t("console.inbox.install.step1Hint")}</small></div></li>
              <li><span className="q-step-n">2</span><div><b>{t("console.inbox.install.step2")}</b><small>{t("console.inbox.install.step2Hint")}</small></div></li>
              <li><span className="q-step-n">3</span><div><b>{t("console.inbox.install.step3")}</b><small>{t("console.inbox.install.step3Hint")}</small></div></li>
            </ol>
            <button type="button" className="q-btn block" onClick={() => setSheet(false)}>{t("console.inbox.install.done")}</button>
          </section>
        </>
      )}
    </>
  );
}
