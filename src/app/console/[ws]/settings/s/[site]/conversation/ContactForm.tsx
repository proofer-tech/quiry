"use client";
import { useState } from "react";
import Link from "next/link";
import { useSaveState } from "@/hooks/useSaveState";
import { SaveStatus } from "@/components/console/SaveStatus";
import { FIELD_KEYS, type FieldKey, type Fields } from "@/lib/contact-fields";
import { t, type Locale } from "@/lib/i18n";

const BELL = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>;

// 새 대화 > 연락처 받기(siteId 가 없으면 워크스페이스 기본값). 저장 값은 필수 여부만이고, 고객 알림을 켠 채널(locked)은 필수로 잠근다. 실제 필수는 서버가 계산한다
export default function ContactForm({ ws, siteId, initial, locked, notifyHref, manage, locale }: {
  ws: string; siteId?: string; initial: Fields; locked: Partial<Record<FieldKey, boolean>>; notifyHref: string; manage: boolean; locale: Locale;
}) {
  const [v, setV] = useState(initial);
  const { state, save, reset } = useSaveState(ws, siteId ? "site-contact" : "ws-contact");
  const T = (k: string) => t(locale, k);
  return (
    <form className={siteId ? undefined : "q-sec"} style={siteId ? { display: "flex", flexDirection: "column", gap: 16 } : undefined}
      onSubmit={(e) => { e.preventDefault(); if (manage) void save({ ...(siteId ? { site_id: siteId } : {}), contact_required: v }); }}>
      {!siteId && <h2>{T("settings.site.contact.title")}</h2>}
      <div className="q-rq">
        {FIELD_KEYS.map((k) => {
          const lock = !!locked[k], on = v[k] || lock, off = !manage;
          const name = `req-${k}${siteId ?? ""}`;
          return (
            <div className="q-rq-row" key={k}>
              <span>{T(`settings.site.contact.${k}`)}</span>
              <span className={`q-rq-seg${lock ? " lock" : ""}`} role="radiogroup" aria-label={T(`settings.site.contact.${k}`)}>
                <label><input type="radio" name={name} checked={!on} disabled={lock || off} onChange={() => { setV({ ...v, [k]: false }); reset(); }} />{T("settings.site.contact.optional")}</label>
                <label><input type="radio" name={name} checked={on} disabled={lock || off} onChange={() => { setV({ ...v, [k]: true }); reset(); }} />{T("settings.site.contact.required")}</label>
              </span>
              <span className="q-rq-note">
                {lock && <Link className="q-rq-on" href={notifyHref} title={T("settings.site.contact.notifyOnTitle")} aria-label={T("settings.site.contact.notifyOnAria")}>{BELL}{T("settings.site.contact.notifyOn")}</Link>}
              </span>
            </div>
          );
        })}
      </div>
      <p className="q-rq-help">{T("settings.site.contact.help")}</p>
      {manage && (
        <div className="q-actions">
          <button className="q-btn" disabled={state === "saving"}>{T("common.save")}</button>
          <SaveStatus state={state} failKey="settings.site.contact.saveFailed" locale={locale} />
        </div>
      )}
    </form>
  );
}
