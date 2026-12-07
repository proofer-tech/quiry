"use client";
import { useState, useTransition } from "react";
import { setContactSendPrefAction } from "@/app/send/actions";

// 고객 상세의 "발송 메일·문자 받기"(시안 NewsSubscribers). 연동에서 센드를 켠 워크스페이스에만 보인다.
// 이 값은 문의 답변 알림과 별개다. 끄면 센드의 어떤 발송에도 들어가지 않는다(문의 답변 알림은 그대로 간다).
type Row = { on: boolean; date: string; via: string };
export default function ContactSendPrefs({ ws, contactId, mail, sms, canEdit, T }: { ws: string; contactId: string; mail: Row; sms: Row; canEdit: boolean; T: Record<string, string> }) {
  const [state, setState] = useState({ mail, sms });
  const [pending, start] = useTransition();
  const [err, setErr] = useState(false);
  const flip = (k: "mail" | "sms") => start(async () => {
    setErr(false);
    const next = !state[k].on;
    const r = await setContactSendPrefAction(ws, contactId, k, !next).catch(() => ({ ok: false }));
    if (r.ok) setState((p) => ({ ...p, [k]: { on: next, date: "", via: next ? "" : T["via.console"] } })); else setErr(true);
  });
  return (
    <section className="q-cd-notify">
      <h2 className="q-cd-h">{T.title}</h2>
      {(["mail", "sms"] as const).map((k) => {
        const v = state[k];
        return (
          <div key={k} className={`q-cd-nrow${v.on ? "" : " no"}`}>
            <span className="tx">
              <b>{T[`${k}${v.on ? "On" : "Off"}`]}</b>
              <small>{v.on ? T[`${k}OnHelp`] : [v.date, v.via].filter(Boolean).join(" ")}</small>
            </span>
            {canEdit
              ? <button type="button" className={`sw${v.on ? "" : " off"}`} role="switch" aria-checked={v.on} aria-label={T[`${k}Switch`]} disabled={pending} onClick={() => flip(k)} />
              : <span className={`sw${v.on ? "" : " off"}`} role="img" aria-label={T[`${k}${v.on ? "On" : "Off"}`]} />}
          </div>
        );
      })}
      {err && <p className="q-flash err" role="alert">{T.error}</p>}
      <p className="q-muted">{T.note}</p>
    </section>
  );
}
