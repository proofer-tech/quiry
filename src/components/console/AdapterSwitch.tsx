"use client";

import { useState, useTransition } from "react";
import { t, type Locale } from "@/lib/i18n";
import { toggleAdapter } from "@/app/console/[ws]/settings/notifications/actions";

// 알림 채널 켜기/끄기 스위치. 바꾸면 바로 저장하고, 실패하면 원래 값으로 되돌린다
export default function AdapterSwitch({ ws, id, name, enabled, locked, locale }: { locale: Locale; ws: string; id: string; name: string; enabled: boolean; locked?: boolean }) {
  const [on, setOn] = useState(enabled);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <>
      <label className="q-sw">
        <input type="checkbox" role="switch" checked={on} disabled={locked || busy} aria-label={name} onChange={(e) => {
          const next = e.target.checked;
          setOn(next); setErr(null);
          start(async () => {
            try { await toggleAdapter(ws, id, next); } catch { setOn(!next); setErr(t(locale, "console.common.saveFailed")); }
          });
        }} />
        <span className="q-sw-t" aria-hidden="true" />
        <span className="q-sw-l">{t(locale, on ? "console.common.switchOn" : "console.common.switchOff")}</span>
      </label>
      {err && <span className="q-err" role="alert">{err}</span>}
    </>
  );
}
