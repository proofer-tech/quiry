"use client";

import { useState, useTransition } from "react";
import { createTextAction, updateTextAction } from "./actions";
import { MdBlock } from "@/lib/term-md";

// 동의 문구 편집(TermItemDetail 의 동의 문구 탭). 초안이 없으면 시행일과 본문으로 만들고, 있으면 본문을 고친다. 미리보기는 공개 약관 페이지와 같은 MdBlock 이다.
// ponytail: 미리보기는 본문 전체를 한 번에 그린다. 수십 KB 에서 입력이 느려지면 디바운스를 건다
export default function TextEditor({ ws, itemId, textId, initial, effectiveOn, can, T }: { ws: string; itemId: string; textId: string | null; initial: string; effectiveOn: string; can: boolean; T: Record<"eff" | "effHint" | "body" | "ph" | "preview" | "empty" | "create" | "save" | "saved" | "err.invalid" | "err.forbidden" | "err.fail", string> }) {
  const [body, setBody] = useState(initial), [eff, setEff] = useState(effectiveOn), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, run] = useTransition();
  const dirty = textId ? body !== initial : true;
  const ok = can && !busy && !!body.trim() && dirty && (!!textId || !!eff);
  const done = (r: { ok: boolean; error?: string }, okText: string) => setMsg(r.ok ? { ok: true, t: okText } : { ok: false, t: T[`err.${r.error === "forbidden" || r.error === "invalid" ? r.error : "fail"}` as "err.fail"] });
  return (
    <form className="td-ed" onSubmit={(e) => {
      e.preventDefault(); if (!ok) return; setMsg(null);
      run(async () => { done(textId ? await updateTextAction(ws, textId, body) : await createTextAction(ws, itemId, eff, body), T.saved); });
    }}>
      {!textId && <label className="td-f"><span>{T.eff}</span>
        <input type="date" className="sd-input sd-num" value={eff} onChange={(e) => setEff(e.target.value)} disabled={!can} required />
        <small>{T.effHint}</small></label>}
      <div className="td-ed-cols">
        <label className="td-f"><span>{T.body}</span>
          <textarea className="sd-input td-ed-ta" value={body} placeholder={T.ph} disabled={!can} onChange={(e) => { setBody(e.target.value); setMsg(null); }} spellCheck={false} /></label>
        <div className="td-f"><span>{T.preview}</span>
          <div className="td-md" aria-live="polite">{body.trim() ? <MdBlock text={body} /> : <p className="sd-muted">{T.empty}</p>}</div></div>
      </div>
      <div className="td-ed-foot">
        <button type="submit" className="sd-btn" disabled={!ok}>{textId ? T.save : T.create}</button>
        {msg && <span className={msg.ok ? "sd-muted" : "td-err"} role={msg.ok ? "status" : "alert"}>{msg.t}</span>}
      </div>
    </form>
  );
}
