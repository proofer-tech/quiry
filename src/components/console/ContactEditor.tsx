"use client";

import { useState } from "react";
import { t, type Locale } from "@/lib/i18n";
import { useConsoleAction } from "@/hooks/useConsoleAction";

export default function ContactEditor({ ws, contactId, name, memo, canEdit, locale }: { locale: Locale; ws: string; contactId: string; name: string | null; memo: string | null; canEdit: boolean }) {
  const [n, setN] = useState(name ?? "");
  const [m, setM] = useState(memo ?? "");
  const [saved, setSaved] = useState<string | null>(null);
  const { pending: busy, error, clear, call } = useConsoleAction();
  const msg = error ?? saved;
  const reset = () => { setSaved(null); clear(); };
  const dirty = n !== (name ?? "") || m !== (memo ?? "");

  if (!canEdit) {
    return (
      <>
        <h3>{t(locale, "console.common.customerNote")}</h3>
        {memo ? <p className="q-cnote">{memo}</p> : <p><span className="q-none">{t(locale, "common.none")}</span></p>}
      </>
    );
  }
  return (
    <>
      <h3>{t(locale, "console.contactPanel.nameAndNote")}</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <label className="sr-only" htmlFor={`cn-${contactId}`}>{t(locale, "console.common.name")}</label>
        <input id={`cn-${contactId}`} className="q-input sm" placeholder={t(locale, "console.common.name")} value={n} maxLength={100} onChange={(e) => { setN(e.target.value); reset(); }} />
        <label className="sr-only" htmlFor={`cm-${contactId}`}>{t(locale, "console.common.customerNote")}</label>
        <textarea id={`cm-${contactId}`} className="q-textarea" style={{ minHeight: 72 }} placeholder={t(locale, "console.common.customerNote")} value={m} maxLength={4000} onChange={(e) => { setM(e.target.value); reset(); }} />
        <div className="q-actions">
          <span className="q-muted" role="status">{msg}</span>
          <button className="q-btn outline end" disabled={!dirty || busy} aria-busy={busy} onClick={() => { setSaved(null); call(ws, "contact-edit", { contact_id: contactId, name: n, memo: m }, { refresh: true, onDone: () => setSaved(t(locale, "console.contactPanel.saved")) }); }}>{t(locale, busy ? "common.saving" : "common.save")}</button>
        </div>
      </div>
    </>
  );
}
