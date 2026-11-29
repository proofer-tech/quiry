"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { t, type Locale } from "@/lib/i18n";
import { consoleApi } from "./api";

export default function ContactEditor({ ws, contactId, name, memo, canEdit, locale }: { locale: Locale; ws: string; contactId: string; name: string | null; memo: string | null; canEdit: boolean }) {
  const router = useRouter();
  const [n, setN] = useState(name ?? "");
  const [m, setM] = useState(memo ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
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
        <input id={`cn-${contactId}`} className="q-input sm" placeholder={t(locale, "console.common.name")} value={n} maxLength={100} onChange={(e) => { setN(e.target.value); setMsg(null); }} />
        <label className="sr-only" htmlFor={`cm-${contactId}`}>{t(locale, "console.common.customerNote")}</label>
        <textarea id={`cm-${contactId}`} className="q-textarea" style={{ minHeight: 72 }} placeholder={t(locale, "console.common.customerNote")} value={m} maxLength={4000} onChange={(e) => { setM(e.target.value); setMsg(null); }} />
        <div className="q-actions">
          <span className="q-muted" role="status">{msg}</span>
          <button className="q-btn outline end" disabled={!dirty || busy} aria-busy={busy} onClick={() => start(async () => {
            try { await consoleApi(ws, "contact-edit", { contact_id: contactId, name: n, memo: m }); setMsg(t(locale, "console.contactPanel.saved")); router.refresh(); }
            catch (e) { setMsg((e as Error).message); }
          })}>{t(locale, busy ? "common.saving" : "common.save")}</button>
        </div>
      </div>
    </>
  );
}
