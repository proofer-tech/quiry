"use client";

import { useRef, useState, useTransition } from "react";
import { copyCandidatesAction, importItemsAction, type CopyRow } from "./actions";

// 다른 사이트에서 가져오기(시안 TermItemsCopy): 원본 사이트와 배포한 항목을 골라 대상 사이트의 초안으로 복사한다.
type Site = { id: string; name: string; domain: string | null };
type Txt = Record<"btn" | "title" | "close" | "to" | "from" | "items" | "pick" | "none" | "new" | "draft" | "over" | "unpub" | "unpubV" | "note" | "go" | "done" | "cancel" | "kindT" | "kindC" | "err.forbidden" | "err.invalid" | "err.fail", string>;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export default function TermCopy({ ws, to, sites, can, T, variant = "head" }: { ws: string; to: Site; sites: Site[]; can: boolean; T: Txt; variant?: "head" | "banner" }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const others = sites.filter((s) => s.id !== to.id);
  const [from, setFrom] = useState(""), [rows, setRows] = useState<CopyRow[]>([]), [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, run] = useTransition();
  const src = others.find((s) => s.id === from);
  const load = (id: string) => {
    setFrom(id); setRows([]); setSel(new Set()); setMsg(null);
    if (id) run(async () => {
      const r = await copyCandidatesAction(ws, id, to.id);
      if (!r) return setMsg({ ok: false, t: T["err.fail"] });
      setRows(r);
      // 배포했고 대상에 쓰는 중인 초안이 없는 항목은 처음부터 골라 둔다
      setSel(new Set(r.filter((x) => x.version && x.mode !== "over").map((x) => x.id)));
    });
  };
  const go = () => run(async () => {
    const r = await importItemsAction(ws, from, to.id, [...sel]);
    if (r.ok) { setMsg({ ok: true, t: T.done }); setSel(new Set()); dlg.current?.close(); } else setMsg({ ok: false, t: T[`err.${r.error === "too_close" ? "fail" : r.error}`] });
  });
  const open = () => { setMsg(null); dlg.current?.showModal(); };
  return (
    <>
      <button type="button" className={variant === "head" ? "sd-btn ghost" : "sd-btn outline xs"} disabled={!can || !others.length} onClick={open}>{T.btn}</button>
      <dialog ref={dlg} className="td-dlg td-cp" aria-labelledby="td-cp-t">
        <header className="td-cph"><h2 id="td-cp-t">{T.title}</h2><button type="button" className="sd-btn ghost xs" aria-label={T.close} onClick={() => dlg.current?.close()}>×</button></header>
        <div className="td-cpto"><span>{T.to}</span><b>{to.name}</b><span>{to.domain}</span></div>
        <label className="td-f"><span>{T.from}</span>
          <select className="sd-input" value={from} onChange={(e) => load(e.target.value)}>
            <option value="">{T.pick}</option>
            {others.map((s) => <option key={s.id} value={s.id}>{s.name}{s.domain ? ` (${s.domain})` : ""}</option>)}
          </select>
        </label>
        {src && <div className="td-f"><span>{fill(T.items, { site: src.name })}</span>
          <div className="td-cpl">{rows.map((r) => {
            const off = !r.version;
            return (
              <label key={r.id} className={`td-cpr${off ? " off" : ""}`}>
                <input type="checkbox" disabled={off} checked={sel.has(r.id)} onChange={(e) => setSel((p) => { const n = new Set(p); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} />
                <span><b>{r.name} <span className={`sd-chip${r.template_key ? " brand" : ""}`}>{r.template_key ? T.kindT : T.kindC}</span></b>
                  <small>{off ? fill(T.unpub, { site: src.name }) : fill(T[r.mode], { site: to.name })}</small></span>
                <span className="sd-num">{off ? T.unpubV : r.version}</span>
              </label>
            );
          })}</div></div>}
        {src && <p className="sd-muted">{fill(T.note, { from: src.name, to: to.name })}</p>}
        {msg && !msg.ok && <p className="td-err" role="alert">{msg.t}</p>}
        <div className="td-dact"><button type="button" className="sd-btn outline" onClick={() => dlg.current?.close()}>{T.cancel}</button>
          <button type="button" className="sd-btn" disabled={busy || !sel.size} onClick={go}>{fill(T.go, { n: sel.size })}</button></div>
      </dialog>
    </>
  );
}
