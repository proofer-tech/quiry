"use client";
import { useState, useTransition } from "react";
import Icon from "@/components/console/Icon";
import { manualConsentAction } from "@/app/lead/[ws]/actions";

// 동의 직접 입력. 경로와 증빙 메모가 없으면 버튼이 눌리지 않고, 서버도 같은 조건으로 다시 막는다.
export default function ConsentManual({ ws, contactId, items, T }: { ws: string; contactId: string; items: { id: string; name: string }[]; T: Record<string, string> }) {
  const [open, setOpen] = useState(false), [item, setItem] = useState(items[0]?.id ?? ""), [path, setPath] = useState(""), [date, setDate] = useState(""), [ev, setEv] = useState(""), [bad, setBad] = useState(false), [busy, run] = useTransition();
  if (!open) return <button type="button" className="q-btn xs" onClick={() => setOpen(true)}>{T.open}</button>;
  const ok = !!item && !!path && ev.trim().length > 0;
  // 시안 LeadConsent: 단추 아래에 뜨는 카드. 헤더에 닫기, 증빙 메모는 여러 줄, 하단은 취소(ghost)와 동의 넣기(오른쪽)
  return (
    <span className="q-cd-manual">
      <button type="button" className="q-btn xs" aria-expanded="true" onClick={() => setOpen(false)}>{T.open}</button>
      <form className="q-card" role="dialog" aria-label={T.open} onSubmit={(e) => { e.preventDefault(); if (!ok) return; setBad(false); run(async () => { const r = await manualConsentAction(ws, contactId, { item, path, evidence: ev, date }); if (r.ok) { setOpen(false); setPath(""); setEv(""); setDate(""); } else setBad(true); }); }}>
        <div className="ch"><h3>{T.open}</h3><button type="button" className="q-btn ghost icon" aria-label={T.cancel} onClick={() => setOpen(false)}><Icon name="x" /></button></div>
        <div className="cb">
          <label className="q-field"><span className="lbl">{T.item}</span><select className="q-input" value={item} onChange={(e) => setItem(e.target.value)}>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
          <label className="q-field"><span className="lbl">{T.path}</span><select className="q-input" value={path} onChange={(e) => setPath(e.target.value)}><option value="">{T.pathPick}</option>{["phone", "paper", "event"].map((p) => <option key={p} value={p}>{T[`path.${p}`]}</option>)}</select></label>
          <label className="q-field"><span className="lbl">{T.date}</span><input className="q-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="q-field"><span className="lbl">{T.evidence} <span className="req">{T.required}</span></span><textarea className="q-input" rows={3} value={ev} maxLength={500} onChange={(e) => setEv(e.target.value)} placeholder={T.evidencePh} /></label>
          <p className="q-muted">{T.note}</p>
          {bad && <p className="q-flash err" role="alert">{T.fail}</p>}
          <div className="acts"><button type="button" className="q-btn ghost" onClick={() => setOpen(false)}>{T.cancel}</button><button type="submit" className="q-btn end" disabled={!ok || busy}>{T.submit}</button></div>
        </div>
      </form>
    </span>
  );
}
