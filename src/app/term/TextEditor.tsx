"use client";

import { useState, useTransition, type ReactNode } from "react";
import { createTextAction, updateTextAction } from "./actions";
import { MdBlock } from "@/lib/term-md";
import MdEditor from "./MdEditor";

// 동의 문구 편집(TermItemDetail 의 동의 문구 탭). 초안이 없으면 시행일과 본문으로 만들고, 있으면 본문을 고친다. 미리보기는 공개 약관 페이지와 같은 MdBlock 이다.
// ponytail: 미리보기는 본문 전체를 한 번에 그린다. 수십 KB 에서 입력이 느려지면 디바운스를 건다
export default function TextEditor({ ws, itemId, itemName, textId, initial, effectiveOn, base, version, can, T, L, children }: { ws: string; itemId: string; itemName: string; textId: string | null; initial: string; effectiveOn: string; base: string | null; version: string | null; can: boolean; children?: ReactNode; T: Record<"editing" | "basedOn" | "firstVer" | "verHint" | "recv" | "recvHint" | "eff" | "effHint" | "body" | "ph" | "preview" | "empty" | "create" | "save" | "saved" | "err.invalid" | "err.forbidden" | "err.fail", string>; L: React.ComponentProps<typeof MdEditor>["L"] }) {
  const [body, setBody] = useState(initial), [eff, setEff] = useState(effectiveOn), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, run] = useTransition();
  const dirty = body !== initial;
  const ok = can && !busy && !!body.trim() && dirty && (!!textId || !!eff);
  const done = (r: { ok: boolean; error?: string }, okText: string) => setMsg(r.ok ? { ok: true, t: okText } : { ok: false, t: T[`err.${r.error === "forbidden" || r.error === "invalid" ? r.error : "fail"}` as "err.fail"] });
  // PublishButton 이 자기 form 을 품고 있어 편집 쪽은 form 을 쓰지 않는다(중첩 금지)
  const submit = () => { if (!ok) return; setMsg(null); run(async () => { done(textId ? await updateTextAction(ws, textId, body) : await createTextAction(ws, itemId, eff, body), T.saved); }); };
  return (
    <div className="td-ed">
      <div className="td-ed-cols">
        <div className="td-f2">
          <div className="td-sech"><h2>{T.editing}</h2><span className="td-tiny">{base ? T.basedOn.replace("{ver}", base) : T.firstVer}</span></div>
          <MdEditor value={body} onChange={(v) => { setBody(v); setMsg(null); }} disabled={!can} label={T.body} placeholder={T.ph} L={L} />
          <label className="td-eff"><span className="sd-muted">{T.eff}</span>
            {textId ? <b className="sd-num">{eff}</b> : <input type="date" className="sd-input sd-num" value={eff} onChange={(e) => setEff(e.target.value)} disabled={!can} required />}
            <span className="sd-muted">{textId && version ? T.verHint.replace("{ver}", version) : T.effHint}</span></label>
          <div className="td-ed-foot">
            <button type="button" className="sd-btn outline" disabled={!ok} onClick={submit}>{textId ? T.save : T.create}</button>
            {children}
            {msg && <span className={msg.ok ? "sd-muted" : "td-err"} role={msg.ok ? "status" : "alert"}>{msg.t}</span>}
          </div>
        </div>
        <div className="td-f2">
          <div className="td-sech"><h2>{T.recv}</h2></div>
          <div className="td-card"><div className="td-cb">
            <label className="td-chk"><input type="checkbox" checked={false} readOnly disabled /><b>{itemName}</b></label>
            <div className="td-md" aria-live="polite">{body.trim() ? <MdBlock text={body} /> : <p className="sd-muted">{T.empty}</p>}</div>
          </div></div>
          <p className="td-tiny">{T.recvHint}</p>
        </div>
      </div>
    </div>
  );
}
