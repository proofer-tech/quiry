"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SaveStatus } from "@/components/console/SaveStatus";
import type { SaveState } from "@/hooks/useSaveState";
import { t, type Locale } from "@/lib/i18n";
import type { FormDefaults } from "@/lib/app-settings";
import { saveFormDefaults } from "./actions";

// 폼 앱 설정: 새 설문 기본값(시안 SettingsForm). 이미 있는 설문은 바뀌지 않는다
export default function FormDefaultsForm({ ws, locale, initial, manage }: { ws: string; locale: Locale; initial: FormDefaults; manage: boolean }) {
  const T = (k: string) => t(locale, `settings.app.${k}`);
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [state, setState] = useState<SaveState>("idle");
  const set = (p: Partial<FormDefaults>) => { setV({ ...v, ...p }); setState("idle"); };
  const submit = async () => {
    setState("saving");
    const r = await saveFormDefaults(ws, v).catch(() => ({ ok: false }));
    setState(r.ok ? "saved" : "error");
    if (r.ok) router.refresh();
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (manage) void submit(); }}>
      <header className="q-head"><div><h1>{t(locale, "settings.app.form.defaults")}</h1><p className="q-muted">{T("sf.desc")}</p></div></header>
      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <h2>{T("sf.head")}</h2>
        <div className="q-frow"><span className="lbl">{T("sf.logo")}</span>
          <span role="radiogroup" aria-label={T("sf.logo")} style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            {(["site", "workspace"] as const).map((x) => (
              <label key={x} className="q-check"><input type="radio" name="logo" checked={v.header_source === x} disabled={!manage} onChange={() => set({ header_source: x })} /> {T(x === "site" ? "sf.logoSite" : "sf.logoWs")}</label>
            ))}
          </span></div>
      </section>
      <section className="q-sec">
        <h2>{T("sf.after")}</h2>
        <label className="q-frow"><span className="lbl">{T("sf.done")}</span>
          <input className="q-input" style={{ maxWidth: 400 }} value={v.done_message} maxLength={80} placeholder={T("sf.donePh")} disabled={!manage} onChange={(e) => set({ done_message: e.target.value })} /></label>
        {manage ? <div className="q-actions"><button className="q-btn" disabled={state === "saving"}>{t(locale, "common.save")}</button><SaveStatus state={state} failKey="settings.app.ss.saveFailed" locale={locale} /></div>
          : <p className="q-muted">{T("ss.readOnly")}</p>}
      </section>
    </form>
  );
}
