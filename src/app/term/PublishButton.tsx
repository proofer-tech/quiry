"use client";

import { useRef, useState, useTransition } from "react";
import { publishTextAction } from "./actions";

// 배포 버튼과 모달(TermItemPublish). 버튼에는 버전 이름이 없고 모달에서 배포 메모(필수)와 책임 확인을 받는다.
type Txt = Record<"btn" | "title" | "item" | "ver" | "eff" | "effHint" | "note" | "req" | "ph" | "hint" | "agree" | "cancel" | "close" | "err.invalid" | "err.forbidden" | "err.fail", string>;

export default function PublishButton({ ws, textId, itemName, version, effectiveOn, liveNote, can, T }: { ws: string; textId: string; itemName: string; version: string; effectiveOn: string; liveNote: string | null; can: boolean; T: Txt }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [eff, setEff] = useState(effectiveOn), [note, setNote] = useState(""), [agree, setAgree] = useState(false), [err, setErr] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const ok = !!note.trim() && agree && !!eff;
  return (
    <>
      <button type="button" className="sd-btn" disabled={!can} onClick={() => { setErr(null); dlg.current?.showModal(); }}>{T.btn}</button>
      <dialog ref={dlg} className="td-dlg td-pub" aria-labelledby="td-pub-t">
        <form onSubmit={(e) => { e.preventDefault(); if (!ok) return; run(async () => { const r = await publishTextAction(ws, textId, note, agree, eff); if (r.ok) { setNote(""); setAgree(false); dlg.current?.close(); } else setErr(T[`err.${r.error}`]); }); }}>
          <div className="td-mh"><h2 id="td-pub-t">{T.title}</h2>
            <button type="button" className="td-ib" aria-label={T.close} onClick={() => dlg.current?.close()}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button></div>
          <div className="td-mb">
          <dl className="td-math">
            <div><dt>{T.item}</dt><dd>{itemName}</dd></div>
            <div><dt>{T.ver}</dt><dd className="sd-num">{version}</dd></div>
          </dl>
          <label className="td-f"><span>{T.eff}</span>
            <input type="date" className="sd-input sd-num" value={eff} onChange={(e) => setEff(e.target.value)} required />
            <small>{T.effHint}</small></label>
          <label className="td-f"><span>{T.note} <b className="td-req">{T.req}</b></span>
            <textarea className="sd-input td-ta" rows={4} maxLength={500} value={note} placeholder={T.ph} onChange={(e) => setNote(e.target.value)} required />
            <small>{T.hint}</small></label>
          <label className="td-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>{T.agree}</span></label>
          {liveNote && <p className="td-tiny">{liveNote}</p>}
          {err && <p className="td-err" role="alert">{err}</p>}
          </div>
          <div className="td-dact"><button type="button" className="sd-btn ghost" onClick={() => dlg.current?.close()}>{T.cancel}</button>
            <button type="submit" className="sd-btn" disabled={busy || !ok}>{T.btn}</button></div>
        </form>
      </dialog>
    </>
  );
}
