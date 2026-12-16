"use client";

import { useRef, useState, useTransition } from "react";
import { createItemAction, seedItemsAction, type TermResult } from "./actions";

// 목록 머리 버튼 둘: 템플릿에서 추가(기본 템플릿 4개로 만들기), 직접 만들기(이름으로 항목 만들기)
type Txt = Record<"seed" | "create" | "seedTitle" | "seedBody" | "seedGo" | "createTitle" | "createName" | "createPh" | "createGo" | "cancel" | "err.forbidden" | "err.invalid" | "err.fail", string>;

export default function TermActions({ ws, site, can, T }: { ws: string; site: string; can: boolean; T: Txt }) {
  const seed = useRef<HTMLDialogElement>(null), make = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const done = (r: TermResult, d: HTMLDialogElement | null) => { if (r.ok) { setErr(null); setName(""); d?.close(); } else setErr(T[`err.${r.error === "too_close" ? "fail" : r.error}`]); };
  return (
    <>
      <button type="button" className="sd-btn outline" disabled={!can} onClick={() => { setErr(null); seed.current?.showModal(); }}>{T.seed}</button>
      <button type="button" className="sd-btn" disabled={!can} onClick={() => { setErr(null); make.current?.showModal(); }}>{T.create}</button>
      <dialog ref={seed} className="td-dlg" aria-labelledby="td-seed-t">
        <h2 id="td-seed-t">{T.seedTitle}</h2>
        <p className="sd-muted">{T.seedBody}</p>
        {err && <p className="td-err" role="alert">{err}</p>}
        <div className="td-dact"><button type="button" className="sd-btn ghost" onClick={() => seed.current?.close()}>{T.cancel}</button>
          <button type="button" className="sd-btn" disabled={busy} onClick={() => run(async () => done(await seedItemsAction(ws, site), seed.current))}>{T.seedGo}</button></div>
      </dialog>
      <dialog ref={make} className="td-dlg" aria-labelledby="td-make-t">
        <form onSubmit={(e) => { e.preventDefault(); run(async () => done(await createItemAction(ws, site, name), make.current)); }}>
          <h2 id="td-make-t">{T.createTitle}</h2>
          <label className="td-f"><span>{T.createName}</span><input className="sd-input" value={name} maxLength={80} placeholder={T.createPh} onChange={(e) => setName(e.target.value)} required /></label>
          {err && <p className="td-err" role="alert">{err}</p>}
          <div className="td-dact"><button type="button" className="sd-btn ghost" onClick={() => make.current?.close()}>{T.cancel}</button>
            <button type="submit" className="sd-btn" disabled={busy || !name.trim()}>{T.createGo}</button></div>
        </form>
      </dialog>
    </>
  );
}
