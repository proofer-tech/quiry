"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { t, type Locale } from "@/lib/i18n";
import { consoleApi } from "./api";

// 병합은 되돌릴 수 없으므로 두 번 눌러야 실행된다
export default function MergeButton({ ws, from, into, locale }: { locale: Locale; ws: string; from: string; into: string }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <span className="end">
      {err && <span className="q-err" role="alert">{err}</span>}
      <button className={`q-btn${armed ? " danger-fill" : " outline"}`} aria-busy={busy} disabled={busy} onBlur={() => setArmed(false)} onClick={() => {
        if (!armed) { setArmed(true); return; }
        start(async () => {
          try { const r = await consoleApi<{ into: string }>(ws, "merge", { from, into }); if (r.into !== into) router.replace(`/console/${ws}/contacts/${r.into}`); else router.refresh(); } catch (e) { setErr((e as Error).message); setArmed(false); }
        });
      }}>{t(locale, busy ? "console.contactDetail.merging" : armed ? "console.contactDetail.mergeConfirm" : "console.contactDetail.merge")}</button>
    </span>
  );
}
