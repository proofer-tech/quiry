"use client";
import { useEffect, useRef, useState } from "react";
import { t, type Locale } from "@/lib/i18n";

// 휴대폰 전체 화면 위젯의 첫 열기 설치 안내 시트(/c/ 의 InstallSheet 와 같은 문구와 모양).
// 기록은 위젯 저장소 키에 남긴다. 저장소가 막혀 있으면 매번 뜨지 않도록 아예 띄우지 않는다.
// ponytail: 코드 발급(/api/widget/handoff)은 시트가 뜰 때 한 번 미리 받는다(새 탭 열기가 사용자 동작 안에서 끝나야 해서). 실패하면 코드 없이 연다.
const KEY = "quiry-w-install-dismissed";

export default function MobileInstall({ L, ws, widget, slug, onDone }: { L: Locale; ws: string; widget: string; slug: string; onDone: () => void }) {
  const [mode, setMode] = useState<"ios" | "android" | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!matchMedia("(max-width:480px)").matches) return;
    if (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true) return;
    try {
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY + "-probe", "1"); localStorage.removeItem(KEY + "-probe"); // 쓰기가 막혀 있으면 던진다
    } catch { return; }
    setMode(/iP(hone|ad|od)/.test(navigator.userAgent) ? "ios" : "android");
    fetch("/api/widget/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ws, widget }) })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && typeof j.code === "string") setCode(j.code); }).catch(() => {});
  }, [ws, widget]);
  useEffect(() => { if (mode) box.current?.focus(); }, [mode]);
  if (!mode) return null;
  const T = (k: string) => t(L, k);
  const dismiss = () => { try { localStorage.setItem(KEY, "1"); } catch { /* 무시 */ } setMode(null); onDone(); };
  const href = `https://quiry.me/c/${encodeURIComponent(slug)}?source=widget&install=1${code ? `&code=${encodeURIComponent(code)}` : ""}`;
  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={T("widget.install.title")} style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, display: "flex", flexDirection: "column", gap: 12, padding: "20px 20px calc(16px + env(safe-area-inset-bottom))", background: "var(--q-surface)", borderTop: "1px solid var(--q-line)", borderRadius: "16px 16px 0 0", boxShadow: "0 -8px 24px rgba(0,0,0,.12)", outline: "none" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <img src="/brand/quiry-app-icon-192.png" alt="" width={60} height={60} style={{ display: "block", width: 60, height: 60, borderRadius: 14, flex: "none" }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <strong style={{ fontSize: 17 }}>{T("widget.install.title")}</strong>
          <span style={{ color: "var(--q-ink-sub)", fontSize: 13 }}>quiry.me</span>
        </div>
      </div>
      <span style={{ color: "var(--q-ink-sub)", fontSize: 14, lineHeight: 1.6 }}>{T("widget.install.lead")}</span>
      {mode === "ios" ? (
        <>
          <a className="qw-btn block" style={{ minHeight: 44 }} href={href} target="_blank" rel="noopener">{T("widget.install.open")}</a>
          <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6, fontSize: 14 }}>
            <li>{T("widget.install.step1")}</li><li>{T("widget.install.step2")}</li><li>{T("widget.install.step3")}</li>
          </ol>
        </>
      ) : (
        <a className="qw-btn block" style={{ minHeight: 44 }} href={href} target="_blank" rel="noopener">{T("widget.install.button")}</a>
      )}
      <button className="qw-link" style={{ minHeight: 44, alignSelf: "center" }} onClick={dismiss}>{T("widget.install.stay")}</button>
    </div>
  );
}
