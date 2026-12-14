"use client";

import { useState, useTransition } from "react";
import { saveNoticeAction } from "./actions";

// 보내는 때 고르기. 안내 메일에서 고객이 바꿀 수 있는 것은 이것 하나다.
export default function NoticeWhen({ ws, kind, value, options, can, err }: { ws: string; kind: "result" | "reconfirm"; value: string; options: { v: string; label: string }[]; can: boolean; err: string }) {
  const [v, setV] = useState(value), [bad, setBad] = useState(false), [busy, run] = useTransition();
  return (
    <>
      <select className="sd-input" style={{ width: "auto" }} value={v} disabled={!can || busy} onChange={(e) => {
        const next = e.target.value, prev = v; setV(next); setBad(false);
        run(async () => { const r = await saveNoticeAction(ws, kind === "result" ? { result: next } : { reconfirm: Number(next) }); if (!r.ok) { setV(prev); setBad(true); } });
      }}>{options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
      {bad && <span className="td-err" role="alert">{err}</span>}
    </>
  );
}
