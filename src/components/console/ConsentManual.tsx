"use client";
import { useState, useTransition } from "react";
import { manualConsentAction } from "@/app/lead/[ws]/actions";

// 동의 직접 입력. 경로와 증빙 메모가 없으면 버튼이 눌리지 않고, 서버도 같은 조건으로 다시 막는다.
export default function ConsentManual({ ws, contactId, items, T }: { ws: string; contactId: string; items: { id: string; name: string }[]; T: Record<string, string> }) {
  const [open, setOpen] = useState(false), [item, setItem] = useState(items[0]?.id ?? ""), [path, setPath] = useState(""), [date, setDate] = useState(""), [ev, setEv] = useState(""), [bad, setBad] = useState(false), [busy, run] = useTransition();
  if (!open) return <button type="button" className="q-btn" onClick={() => setOpen(true)}>{T.open}</button>;
  const ok = !!item && !!path && ev.trim().length > 0;
  return (
    <form className="q-cd-nrow" style={{ flexDirection: "column", alignItems: "stretch" }} onSubmit={(e) => { e.preventDefault(); if (!ok) return; setBad(false); run(async () => { const r = await manualConsentAction(ws, contactId, { item, path, evidence: ev, date }); if (r.ok) { setOpen(false); setPath(""); setEv(""); setDate(""); } else setBad(true); }); }}>
      <label>{T.item}<select className="q-input" value={item} onChange={(e) => setItem(e.target.value)}>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
      <label>{T.path}<select className="q-input" value={path} onChange={(e) => setPath(e.target.value)}><option value="">{T.pathPick}</option>{["phone", "paper", "event"].map((p) => <option key={p} value={p}>{T[`path.${p}`]}</option>)}</select></label>
      <label>{T.date}<input className="q-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label>{T.evidence} <span className="q-chip">{T.required}</span><input className="q-input" value={ev} maxLength={500} onChange={(e) => setEv(e.target.value)} placeholder={T.evidencePh} /></label>
      <p className="q-muted">{T.note}</p>
      {bad && <p className="q-flash err" role="alert">{T.fail}</p>}
      <span><button type="button" className="q-btn ghost" onClick={() => setOpen(false)}>{T.cancel}</button> <button type="submit" className="q-btn" disabled={!ok || busy}>{T.submit}</button></span>
    </form>
  );
}
