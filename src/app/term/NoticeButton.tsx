"use client";

import { useRef, useState, useTransition } from "react";
import { noticeTextAction } from "./actions";
import NoticePreview, { ReasonField, reasonInput, type PvT, type WhyT } from "./NoticePreview";
import { noticeSchedule } from "@/lib/term-notice-rule";

// 알리지 않고 게시한 시행 전 판에 고지 붙이기. 불리한 변경 여부, 보낼 때(규칙 시각, 지금, 그 사이 시각), 안내문을 고르고 보낼 메일을 미리 본다.
type Txt = Record<"btn" | "title" | "unf" | "when" | "rule" | "now" | "at" | "go" | "cancel" | "msg" | "unfOff", string>;
const KST = 9 * 3600_000;
const toLocal = (d: Date) => new Date(d.getTime() + KST).toISOString().slice(0, 16);

export default function NoticeButton({ ws, textId, effectiveOn, lang, T, E, P, hint, ph, Y, note }: { ws: string; textId: string; effectiveOn: string; lang: string; T: Txt; E: Record<string, string>; P: PvT; hint: string; ph: string; Y?: WhyT; note?: string }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [unf, setUnf] = useState(false), [msg, setMsg] = useState(""), [when, setWhen] = useState<"rule" | "now" | "at">("rule"), [at, setAt] = useState("");
  const [why, setWhy] = useState({ code: "", text: "" });
  const [err, setErr] = useState<string | null>(null), [busy, run] = useTransition();
  const now = new Date(), sch = noticeSchedule(effectiveOn, unf, now), unfOff = !noticeSchedule(effectiveOn, true, now).ok;
  const w = when; // 시행일 7일 전 날짜가 지난 판에는 버튼을 열지 않고, 30일 전 날짜가 지났으면 불리한 변경을 고를 수 없다
  const fmt = (d: Date) => new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" }).format(d);
  const sendAt = w === "now" ? "now" : w === "at" && at ? new Date(`${at}:00+09:00`).toISOString() : undefined;
  const ok = !busy && (w !== "at" || !!at) && (why.code !== "custom" || !!why.text.trim());
  return (
    <>
      <button type="button" className="sd-btn outline xs" onClick={() => { setErr(null); dlg.current?.showModal(); }}>{T.btn}</button>
      <dialog ref={dlg} className="td-dlg td-pub" aria-labelledby={`td-ex-${textId}`}>
        <form onSubmit={(e) => { e.preventDefault(); if (!ok) return; run(async () => { const r = await noticeTextAction(ws, textId, { unfavorable: unf, sendAt, message: msg, reason: why.code, reasonText: reasonInput(why).text }); if (r.ok) { setErr(null); dlg.current?.close(); } else setErr((E[`err.${r.error === "too_close" ? "late" : r.error}`] ?? E["err.fail"]).replaceAll("{latest}", "latest" in r ? r.latest : "")); }); }}>
          <div className="td-mh"><h2 id={`td-ex-${textId}`}>{T.title}</h2></div>
          <div className="td-mb">
            {note && <p className="td-err">{note}</p>}
            <label className="td-agree" style={{ background: "transparent", padding: 0 }}><input type="checkbox" checked={unf} disabled={unfOff} onChange={(e) => setUnf(e.target.checked)} /><span>{T.unf}{unfOff && <> <span className="sd-muted">{T.unfOff}</span></>}</span></label>
            <div className="td-f" role="radiogroup" aria-label={T.when}><span>{T.when}</span>
              <div className="td-ex-when">
                <label className="td-nt-opt"><input type="radio" name={`w-${textId}`} checked={w === "rule"} onChange={() => setWhen("rule")} /><span><b>{T.rule.replace("{at}", fmt(sch.at))}</b></span></label>
                <label className="td-nt-opt"><input type="radio" name={`w-${textId}`} checked={w === "now"} onChange={() => setWhen("now")} /><span><b>{T.now}</b></span></label>
                <label className="td-nt-opt"><input type="radio" name={`w-${textId}`} checked={w === "at"} onChange={() => setWhen("at")} /><span><b>{T.at}</b>
                  {w === "at" && <input type="datetime-local" className="sd-input sd-num" value={at} min={toLocal(now)} max={toLocal(sch.at)} onChange={(e) => setAt(e.target.value)} required />}</span></label>
              </div>
            </div>
            {Y && <ReasonField value={why} onChange={setWhy} T={Y} />}
            <label className="td-f"><span>{T.msg}</span>
              <textarea className="sd-input td-ta" rows={4} maxLength={3000} value={msg} placeholder={ph} onChange={(e) => setMsg(e.target.value)} />
              <small>{hint}</small></label>
            <NoticePreview ws={ws} textId={textId} message={msg} reason={reasonInput(why)} lang={lang} T={P} />
            {err && <p className="td-err" role="alert">{err}</p>}
          </div>
          <div className="td-dact"><button type="button" className="sd-btn ghost" onClick={() => dlg.current?.close()}>{T.cancel}</button>
            <button type="submit" className="sd-btn" disabled={!ok}>{T.go}</button></div>
        </form>
      </dialog>
    </>
  );
}
