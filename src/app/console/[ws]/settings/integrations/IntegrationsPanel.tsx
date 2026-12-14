"use client";

import { useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";

export type Svc = { id: "lead" | "form" | "link" | "send" | "term"; on: boolean; note?: string; base?: { badge: string; always: string }; name: string; addr: string; desc: string; where: string[]; leave: string[]; keep: string[] };
type Tx = { on: string; off: string; switchLabel: string; where: string; error: string; leaveTitle: string; leave: string; keep: string; cancel: string; confirm: string };

const IC: Record<Svc["id"], { bg: string; fg: string; icon: ReactNode }> = {
  lead: { bg: "#F3EEFF", fg: "#6D28D9", icon: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></> },
  form: { bg: "var(--q-form-soft, #E8F6F7)", fg: "var(--q-form, #0E7581)", icon: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></> },
  link: { bg: "var(--q-link-soft, #E6F4FC)", fg: "var(--q-link, #0A7BC4)", icon: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></> },
  term: { bg: "#F1F7E6", fg: "#4D7C0F", icon: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="m9 15 2 2 4-4" /></> },
  send: { bg: "#FFF1E8", fg: "#C2410C", icon: <><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" /></> },
};

// 켜기는 바로 저장하고, 끄기는 확인 창(메뉴와 화면에서 빠지는 곳, 그대로인 것)을 거친다
export default function IntegrationsPanel({ svcs, manage, save, tx }: { svcs: Svc[]; manage: boolean; save: (id: string, on: boolean) => Promise<boolean>; tx: Tx }) {
  const [state, setState] = useState(() => Object.fromEntries(svcs.map((s) => [s.id, s.on])) as Record<string, boolean>);
  const [ask, setAsk] = useState<Svc | null>(null);
  const [err, setErr] = useState(false);
  const [pending, start] = useTransition();
  const dlg = useRef<HTMLDialogElement>(null);
  const apply = (s: Svc, next: boolean) => {
    setErr(false);
    start(async () => {
      const ok = await save(s.id, next).catch(() => false);
      if (ok) setState((p) => ({ ...p, [s.id]: next })); else setErr(true);
      dlg.current?.close(); setAsk(null);
    });
  };
  const fill = (s: string, name: string) => s.replace("{name}", name);
  return (
    <>
      <div className="q-svc">
        {svcs.map((s) => {
          const on = state[s.id];
          const ic = IC[s.id];
          return (
            <div key={s.id} className={`q-svc-row${on ? "" : " off"}`}>
              <span className="q-svc-ic" style={{ background: ic.bg, color: ic.fg }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ic.icon}</svg></span>
              <div className="q-svc-t">
                <b>{s.name}<small>{s.addr}</small>{s.base && <span className="q-svc-base">{s.base.badge}</span>}</b>
                <p>{s.desc}</p>
                <div className="q-svc-w" aria-label={tx.where}>{s.where.map((w) => <span key={w}>{w}</span>)}</div>
                {s.note && state[s.id] && <p className="q-svc-note">{s.note}</p>}
              </div>
              {s.base ? <span className="q-sw-l" style={{ color: "var(--q-ink)" }}>{s.base.always}</span> : <label className="q-sw">
                <input type="checkbox" role="switch" checked={on} disabled={!manage || pending} aria-label={fill(tx.switchLabel, s.name)}
                  onChange={(e) => { if (e.target.checked) apply(s, true); else { setAsk(s); dlg.current?.showModal(); } }} />
                <span className="q-sw-t" aria-hidden="true" />
                <span className="q-sw-l">{on ? tx.on : tx.off}</span>
              </label>}
            </div>
          );
        })}
      </div>
      {err && <p className="q-flash err" role="alert">{tx.error}</p>}
      <dialog ref={dlg} className="q-integ-dlg" aria-labelledby="integ-title" onClose={() => setAsk(null)}>
        {ask && (
          <>
            <div className="mh"><h2 id="integ-title">{fill(tx.leaveTitle, ask.name)}</h2></div>
            <div className="mb">
              <div className="lst"><b>{tx.leave}</b><ul>{ask.leave.map((x) => <li key={x}>{x}</li>)}</ul></div>
              <div className="lst keep"><b>{tx.keep}</b><ul>{ask.keep.map((x) => <li key={x}>{x}</li>)}</ul></div>
            </div>
            <div className="mf">
              <button type="button" className="q-btn outline" onClick={() => dlg.current?.close()}>{tx.cancel}</button>
              <button type="button" className="q-btn danger-fill" disabled={pending} onClick={() => apply(ask, false)}>{fill(tx.confirm, ask.name)}</button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
