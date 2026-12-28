"use client";
import { useEffect, useState } from "react";
import type { RecipientMail } from "@/lib/send-data";
import { recipientMailAction } from "./actions";

// 받는 사람 한 명에게 가는 메일을 창으로 보여 준다. 그룹 발송은 사람마다 본문이 달라 줄마다 하나씩 둔다
export function MailView({ ws, id, rid, aria, T }: { ws: string; id: string; rid: string; aria: string; T: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [m, setM] = useState<RecipientMail | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  const show = async () => {
    setOpen(true); setBad(false);
    const r = await recipientMailAction(ws, id, rid).catch(() => null);
    setM(r); setBad(!r);
  };
  return (
    <>
      <button type="button" className="sd-link" aria-label={aria} onClick={show}>{T.open}</button>
      {open && (<>
        <div className="sd-scrim" onClick={() => setOpen(false)} />
        <div className="sd-confirm sd-mailbox" role="dialog" aria-modal="true" aria-label={T.title} style={{ textAlign: "left" }}>
          <h2>{m?.subject || T.title}</h2>
          {bad ? <p role="alert">{T.fail}</p> : !m ? <p role="status">{T.busy}</p> : (<>
            <dl>{m.from && <><dt>{T.from}</dt><dd>{m.from}</dd></>}<dt>{T.to}</dt><dd>{m.name ? `${m.name} (${m.to})` : m.to}</dd></dl>
            <iframe className="sd-mailv" title={T.title} sandbox="" srcDoc={m.html} />
          </>)}
          <div className="acts"><button type="button" className="sd-btn outline" autoFocus onClick={() => setOpen(false)}>{T.close}</button></div>
        </div></>)}
    </>
  );
}
