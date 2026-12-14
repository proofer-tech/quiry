"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SaveStatus } from "@/components/console/SaveStatus";
import type { SaveState } from "@/hooks/useSaveState";
import { t, type Locale } from "@/lib/i18n";
import { PHONE, type SendSettings } from "@/lib/app-settings";
import { btnColor, btnInk, isHex } from "@/lib/send-blocks";
import { saveSendSettings } from "./actions";

// 센드 앱 설정: 보내는 사람과 수신 거부(시안 SettingsSend). 메일 이름과 답장 주소, 수신 거부 문구는 발송에 쓰인다. 문자 번호는 저장만 한다(문자 사업자가 아직 없다)
const LIGHT = "#F5C84C"; // 밝은 버튼 색의 예(시안 SettingsSend). DS 색이 아니라 사용자가 고를 수 있는 버튼 색의 예다
type Value = Required<Omit<SendSettings, "sms_numbers">> & { sms_numbers: { number: string; default?: boolean }[] };
export default function SendSettingsForm({ ws, locale, initial, fromAddr, manage }: { ws: string; locale: Locale; initial: Value; fromAddr: string; manage: boolean }) {
  const T = (k: string) => t(locale, `settings.app.${k}`);
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [num, setNum] = useState("");
  const [bad, setBad] = useState(false);
  const [state, setState] = useState<SaveState>("idle");
  const [hex, setHex] = useState(initial.btn_color); // 코드 칸은 치는 동안 형식이 안 맞을 수 있다. 맞을 때만 값으로 올린다
  const bc = btnColor(v.btn_color);
  const set = (p: Partial<Value>) => { setV({ ...v, ...p }); setState("idle"); };
  const add = () => {
    const n = num.trim();
    if (!PHONE.test(n)) return setBad(true);
    setBad(false); setNum("");
    if (!v.sms_numbers.some((x) => x.number === n)) set({ sms_numbers: [...v.sms_numbers, { number: n, default: v.sms_numbers.length === 0 }] });
  };
  const drop = (n: string) => { const l = v.sms_numbers.filter((x) => x.number !== n); if (l.length && !l.some((x) => x.default)) l[0] = { ...l[0], default: true }; set({ sms_numbers: l }); };
  const submit = async () => {
    setState("saving");
    const r = await saveSendSettings(ws, v).catch(() => ({ ok: false }));
    setState(r.ok ? "saved" : "error");
    if (r.ok) router.refresh();
  };
  const off = !manage;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (manage) void submit(); }}>
      <header className="q-head"><div><h1>{t(locale, "settings.app.send.sender")}</h1><p className="q-muted">{T("ss.desc")}</p></div></header>
      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <h2>{T("ss.mail")}</h2>
        <label className="q-frow"><span className="lbl">{T("ss.fromName")}</span><input className="q-input" style={{ maxWidth: 400 }} value={v.from_name} maxLength={40} disabled={off} onChange={(e) => set({ from_name: e.target.value })} /></label>
        <div className="q-frow"><span className="lbl">{T("ss.fromAddr")}</span><span><b className="q-num">{fromAddr}</b> <span className="q-muted">{T("ss.fromAddrNote")}</span></span></div>
        <label className="q-frow"><span className="lbl">{T("ss.replyTo")}</span><input className="q-input" type="email" style={{ maxWidth: 400 }} value={v.reply_to} disabled={off} onChange={(e) => set({ reply_to: e.target.value })} /></label>
        <div className="q-frow top"><span className="lbl">{T("ss.btnColor")}</span><span className="q-field">
          <span className="q-actions">
            <input type="color" className="q-colorpick" value={bc} disabled={off} aria-label={T("ss.btnColorPick")} onChange={(e) => { const c = e.target.value.toUpperCase(); setHex(c); set({ btn_color: c }); }} />
            <input className="q-input q-num" style={{ width: 110 }} value={hex || bc} maxLength={7} disabled={off} aria-label={T("ss.btnColorCode")} onChange={(e) => { const raw = e.target.value.trim(), c = raw.startsWith("#") ? raw : `#${raw}`; setHex(raw); if (isHex(c)) set({ btn_color: c.toUpperCase() }); }} />
            <span className="q-bsample" style={{ background: bc, color: btnInk(bc) }}>{T("ss.btnSample")}</span>
            <span className="q-bsample" style={{ background: LIGHT, color: btnInk(LIGHT) }}>{T("ss.btnSampleLight")}</span>
          </span>
          <span className="q-muted">{T("ss.btnColorNote")}</span></span></div>
      </section>
      <section className="q-sec">
        <h2>{T("ss.sms")}</h2>
        {v.sms_numbers.length ? (
          <table className="q-table"><thead><tr><th>{T("ss.number")}</th><th>{T("ss.default")}</th><th /></tr></thead><tbody>
            {v.sms_numbers.map((x) => (
              <tr key={x.number}><td className="q-num"><b>{x.number}</b></td>
                <td><label className="q-check"><input type="radio" name="sms-default" checked={!!x.default} disabled={off} onChange={() => set({ sms_numbers: v.sms_numbers.map((y) => ({ ...y, default: y.number === x.number })) })} /> {T("ss.default")}</label></td>
                <td style={{ textAlign: "right" }}>{manage && <button type="button" className="q-btn" onClick={() => drop(x.number)}>{T("ss.delete")}</button>}</td></tr>
            ))}
          </tbody></table>
        ) : <p className="q-muted">{T("ss.smsNone")}</p>}
        {manage && <div className="q-actions"><input className="q-input" style={{ width: 200 }} value={num} placeholder={T("ss.smsPh")} aria-label={T("ss.number")} onChange={(e) => { setNum(e.target.value); setBad(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
          <button type="button" className="q-btn" onClick={add}>{T("ss.smsAdd")}</button>{bad && <span className="q-muted" role="alert">{T("ss.badNumber")}</span>}</div>}
        <span className="q-muted">{T("ss.smsNote")}</span>
      </section>
      <section className="q-sec" id="unsub">
        <h2>{T("ss.unsub")}</h2>
        <label className="q-frow top"><span className="lbl">{T("ss.unsubText")}</span><span className="q-field"><textarea className="q-textarea" style={{ maxWidth: 480 }} rows={2} maxLength={200} value={v.unsub_text} disabled={off} onChange={(e) => set({ unsub_text: e.target.value })} /><span className="q-muted">{T("ss.unsubHint")}</span></span></label>
        <label className="q-frow"><span className="lbl">{T("ss.free")}</span><input className="q-input q-num" style={{ width: 200 }} value={v.sms_free} disabled={off} onChange={(e) => set({ sms_free: e.target.value })} /></label>
        <span className="q-muted">{T("ss.unsubNote")}</span>
        {manage ? <div className="q-actions"><button className="q-btn" disabled={state === "saving"}>{t(locale, "common.save")}</button><SaveStatus state={state} failKey="settings.app.ss.saveFailed" locale={locale} /></div>
          : <p className="q-muted">{T("ss.readOnly")}</p>}
      </section>
    </form>
  );
}
