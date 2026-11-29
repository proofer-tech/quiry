"use client";
import { useEffect, useState } from "react";
import { t, type Locale } from "@/lib/i18n";

// 설치 안내 시트: standalone 이 아닐 때 처음 한 번만. "브라우저에서 계속"을 누르면 다시 안 뜬다.
// 안드로이드: beforeinstallprompt 를 붙잡아 "콰이어리 앱 설치"로 띄운다. iOS Safari: 공유 -> 홈 화면에 추가 -> 추가 3단계 안내.
const KEY = "quiry-c-install-dismissed";
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export default function InstallSheet({ locale }: { locale: Locale }) {
  const [mode, setMode] = useState<"ios" | "android" | null>(null);
  const [bip, setBip] = useState<BIP | null>(null);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    let seen = false;
    try { seen = !!localStorage.getItem(KEY); } catch { /* 저장소 막힘: 매번 뜨지 않도록 아래에서 닫는다 */ }
    if (standalone || seen) return;
    const ua = navigator.userAgent;
    if (/iP(hone|ad|od)/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) { setMode("ios"); return; }
    const on = (e: Event) => { e.preventDefault(); setBip(e as BIP); setMode("android"); };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  const dismiss = () => { try { localStorage.setItem(KEY, "1"); } catch { /* 무시 */ } setMode(null); };
  if (!mode) return null;
  const T = (k: string) => t(locale, k);
  return (
    <div role="dialog" aria-modal="false" aria-label={T("widget.install.title")} style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, display: "flex", flexDirection: "column", gap: 12, padding: "20px 20px calc(16px + env(safe-area-inset-bottom))", background: "var(--q-surface)", borderTop: "1px solid var(--q-line)", borderRadius: "16px 16px 0 0", boxShadow: "0 -8px 24px rgba(0,0,0,.12)" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <strong style={{ fontSize: 17 }}>{T("widget.install.title")}</strong>
        <span style={{ color: "var(--q-ink-sub)", fontSize: 14 }}>{T("widget.install.lead")}</span>
      </div>
      {mode === "ios" && (
        <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6, fontSize: 14 }}>
          <li>{T("widget.install.step1")}</li><li>{T("widget.install.step2")}</li><li>{T("widget.install.step3")}</li>
        </ol>
      )}
      {mode === "android" && bip && (
        <button className="qw-btn block" style={{ minHeight: 44 }} onClick={async () => { await bip.prompt(); await bip.userChoice.catch(() => null); dismiss(); }}>{T("widget.install.button")}</button>
      )}
      <button className="qw-link" style={{ minHeight: 44, alignSelf: "center" }} onClick={dismiss}>{T("widget.install.continue")}</button>
    </div>
  );
}
