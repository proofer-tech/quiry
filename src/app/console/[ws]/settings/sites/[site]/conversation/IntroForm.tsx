"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";

// 사이트별 소개 카드(제목, 내용). 비우면 위젯이 기본 문구를 쓴다.
export default function IntroForm({ ws, siteId, title, body, manage, locale }: { ws: string; siteId: string; title: string; body: string; manage: boolean; locale: Locale }) {
  const router = useRouter();
  const [v, setV] = useState({ title, body });
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const T = (k: string) => t(locale, k);
  async function save() {
    setState("saving");
    try {
      const r = await fetch(`/api/console/${ws}/site-intro`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ site_id: siteId, intro_title: v.title, intro_body: v.body }) });
      if (!r.ok) throw new Error(String(r.status));
      setState("saved"); router.refresh();
    } catch { setState("error"); }
  }
  const set = (p: Partial<typeof v>) => { setV({ ...v, ...p }); setState("idle"); };
  return (
    <form className="q-sec" style={{ borderTop: 0, paddingTop: 0 }} onSubmit={(e) => { e.preventDefault(); if (manage) void save(); }}>
      <h2>{T("settings.site.intro.title")}</h2>
      <label className="q-frow"><span className="lbl">{T("settings.site.intro.titleLabel")}</span>
        <input className="q-input" value={v.title} maxLength={40} disabled={!manage} onChange={(e) => set({ title: e.target.value })} /></label>
      <label className="q-frow top"><span className="lbl">{T("settings.site.intro.bodyLabel")}</span>
        <textarea className="q-textarea" style={{ minHeight: 72 }} value={v.body} maxLength={200} disabled={!manage} onChange={(e) => set({ body: e.target.value })} /></label>
      {manage && (
        <div className="q-actions">
          <button className="q-btn" disabled={state === "saving"}>{T("common.save")}</button>
          {state === "saved" && <span className="q-muted" role="status">{T("common.saved")}</span>}
          {state === "error" && <span className="q-muted" role="alert" style={{ color: "var(--q-danger)" }}>{T("settings.site.intro.saveFailed")}</span>}
        </div>
      )}
    </form>
  );
}
