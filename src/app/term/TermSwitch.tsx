"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTermSwitchAction } from "./actions";

// Business 의 스위치 하나. 켜는 데 발송이 필요하면 묻고, 저장에 실패하면 되돌린다.
export default function TermSwitch({ ws, field, on, label, needs, err }: { ws: string; field: "autoNotice" | "reconfirm" | "showQuiry"; on: boolean; label: string; needs: string; err: string }) {
  const [v, setV] = useState(on), [bad, setBad] = useState(false), [busy, run] = useTransition();
  const router = useRouter();
  const save = (next: boolean, withSend = false): void => run(async (): Promise<void> => {
    const r = await saveTermSwitchAction(ws, { [field]: next }, withSend).catch(() => ({ ok: false, code: "fail" as const }));
    if (r.code === "needs_send" && confirm(needs)) { save(next, true); return; }
    if (!r.ok) { setV(!next); setBad(true); return; }
    router.refresh();
  });
  return (
    <>
      <label className="td-sw"><input type="checkbox" checked={v} disabled={busy} onChange={(e) => { setV(e.target.checked); setBad(false); save(e.target.checked); }} /><span className="td-swt" /><span className="sd-sr">{label}</span></label>
      {bad && <span className="td-err" role="alert">{err}</span>}
    </>
  );
}
