"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { consoleApi } from "./api";

// 병합은 되돌릴 수 없으므로 두 번 눌러야 실행된다
export default function MergeButton({ ws, from, into }: { ws: string; from: string; into: string }) {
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
      }}>{busy ? "합치는 중" : armed ? "한 번 더 눌러 합치기" : "이 고객으로 합치기"}</button>
    </span>
  );
}
