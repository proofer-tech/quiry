"use client";
import { useState } from "react";
import { planSms } from "@/lib/send-sms-bytes";
import { toVars, type Person } from "@/lib/send-compose-vars";
import SmsTemplate from "../../SmsTemplate";
import { saveSmsTemplateAction } from "../../actions";

export default function SmsCompose({ ws, T, tpls, initialId, write, people, fieldNames }: {
  ws: string; T: Record<string, string>; tpls: { id: string; name: string; body: string }[]; initialId: string; write: boolean; people: Person[]; fieldNames: string[];
}) {
  const first = tpls.find((x) => x.id === initialId);
  const [pick, setPick] = useState(first?.id ?? "");
  const [body, setBody] = useState(first?.body ?? "");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  // 치환 뒤 사람별 바이트: planSms 가 값 없는 사람을 빼고 센다. 받는 사람이 없으면 SmsTemplate 가 계산을 건너뛴다.
  const bytes = (texts: string[]) => {
    const p = planSms(body, people.map(toVars), T.nameFallback);
    return { max: p.maxBytes, longPeople: p.lms };
  };
  const save = async () => {
    const r = await saveSmsTemplateAction(ws, { name: name.trim(), body });
    setMsg(r.ok ? T.smsSaved : T.smsFail);
  };
  return (
    <>
      <div className="sd-fld"><label htmlFor="sms-tpl">{T.smsFrom}</label>
        <select id="sms-tpl" className="sd-input" value={pick} onChange={(e) => { setPick(e.target.value); setBody(tpls.find((x) => x.id === e.target.value)?.body ?? ""); }}>
          <option value="">{T.smsStart}</option>{tpls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select></div>
      <SmsTemplate T={T} value={body} onChange={setBody} people={people} fieldNames={fieldNames} bytes={bytes} />
      {write && <div className="sd-fld"><label htmlFor="sms-name">{T.smsName}</label>
        <input id="sms-name" className="sd-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <button type="button" className="sd-btn" disabled={!name.trim() || !body.trim()} onClick={save}>{T.smsSave}</button> <small className="sd-muted" role="status">{msg}</small></div>}
    </>
  );
}
