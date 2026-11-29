"use client";
import { useState } from "react";
import { useSaveState } from "@/hooks/useSaveState";
import { SaveStatus } from "@/components/console/SaveStatus";
import { t, type Locale } from "@/lib/i18n";

// 사이트별 소개 카드(siteId 가 없으면 워크스페이스 기본값)(제목, 내용). 비우면 위젯이 기본 문구를 쓴다.
export default function IntroForm({ ws, siteId, title, body, manage, locale }: { ws: string; siteId?: string; title: string; body: string; manage: boolean; locale: Locale }) {
  const [v, setV] = useState({ title, body });
  const { state, save, reset } = useSaveState(ws, siteId ? "site-intro" : "ws-intro");
  const T = (k: string) => t(locale, k);
  const set = (p: Partial<typeof v>) => { setV({ ...v, ...p }); reset(); };
  return (
    <form className={siteId ? undefined : "q-sec"} style={siteId ? { display: "flex", flexDirection: "column", gap: 16 } : { borderTop: 0, paddingTop: 0 }}
      onSubmit={(e) => { e.preventDefault(); if (manage) void save({ ...(siteId ? { site_id: siteId } : {}), intro_title: v.title, intro_body: v.body }); }}>
      {!siteId && <h2>{T("settings.site.intro.title")}</h2>}
      <label className="q-frow"><span className="lbl">{T("settings.site.intro.titleLabel")}</span>
        <input className="q-input" value={v.title} maxLength={40} disabled={!manage} onChange={(e) => set({ title: e.target.value })} /></label>
      <label className="q-frow top"><span className="lbl">{T("settings.site.intro.bodyLabel")}</span>
        <textarea className="q-textarea" style={{ minHeight: 72 }} value={v.body} maxLength={200} disabled={!manage} onChange={(e) => set({ body: e.target.value })} /></label>
      {manage && (
        <div className="q-actions">
          <button className="q-btn" disabled={state === "saving"}>{T("common.save")}</button>
          <SaveStatus state={state} failKey="settings.site.intro.saveFailed" locale={locale} />
        </div>
      )}
    </form>
  );
}
