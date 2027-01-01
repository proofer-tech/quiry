"use client";

import { useRef, useState, useTransition } from "react";
import { publishTextAction } from "./actions";
import NoticePreview, { ReasonField, reasonInput, type PvT, type WhyT } from "./NoticePreview";
import { noticeDays, noticeSchedule, notifyByDefault, type PriorVer } from "@/lib/term-notice-rule";

// 배포 버튼과 모달(TermItemPublish). 버튼에는 버전 이름이 없고 모달에서 배포 메모(필수)와 책임 확인을 받는다.
type Txt = Record<"btn" | "title" | "item" | "ver" | "eff" | "effHint" | "note" | "req" | "ph" | "hint" | "agree" | "cancel" | "close" | "err.invalid" | "err.forbidden" | "err.fail" | "err.too_close" | "warn.notify" | "btnNotify" | "nt.label" | "nt.none" | "nt.noneHint" | "nt.yes" | "nt.yesHint" | "nt.to" | "nt.toV" | "nt.when" | "nt.whenV" | "nt.how" | "nt.howV" | "nt.unf" | "nt.unfHint" | "nt.pv" | "nt.foot" | "nt.saved" | "nt.privacy" | "nt.off" | "nt.msg" | "nt.msgHint" | "nt.msgPh" | "err.too_long", string> & { pv: PvT; why: WhyT };

export default function PublishButton({ ws, textId, itemName, version, effectiveOn, liveNote, can, consenters, prior, ad, privacy, site, today, lang, T }: { ws: string; textId: string; itemName: string; version: string; effectiveOn: string; liveNote: string | null; can: boolean; consenters: number; prior: PriorVer[]; ad: boolean; privacy: boolean; site: string; today: string; lang: string; T: Txt }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [eff, setEff] = useState(effectiveOn), [note, setNote] = useState(""), [agree, setAgree] = useState(false), [err, setErr] = useState<string | null>(null);
  const [pick, setNt] = useState<boolean | null>(null), [unf, setUnf] = useState(false), [msg, setMsg] = useState("");
  const [why, setWhy] = useState({ code: "", text: "" });
  const [busy, run] = useTransition();
  // 보낼 날은 시행일 8일 전(불리한 변경은 31일 전) 오전 10시, 알릴 수 있는 마지막 날은 7일(30일) 전. 서버도 같은 규칙으로 다시 확인한다
  const days = noticeDays(unf), sch = eff ? noticeSchedule(eff, unf, new Date()) : null;
  const can7 = !!eff && noticeSchedule(eff, false, new Date()).ok;
  // 사용자가 고르기 전에는 시행일에 따라 기본값이 바뀐다
  const nt = pick ?? notifyByDefault({ consenters, effectiveOn: eff, prior }, new Date());
  const on = nt && can7 && !!sch?.ok;
  const earliest = (n: number) => { const d = new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400_000); return d.toISOString().slice(0, 10); };
  const fmt = (d: Date) => new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" }).format(d);
  const ok = !!note.trim() && agree && !!eff && (!nt || on) && (!on || why.code !== "custom" || !!why.text.trim());
  return (
    <>
      <button type="button" className="sd-btn" disabled={!can} onClick={() => { setErr(null); dlg.current?.showModal(); }}>{T.btn}</button>
      <dialog ref={dlg} className="td-dlg td-pub" aria-labelledby="td-pub-t">
        <form onSubmit={(e) => { e.preventDefault(); if (!ok) return; run(async () => { const r = await publishTextAction(ws, textId, note, agree, eff, { to: on ? "consenters" : "none", unfavorable: on && unf, message: on ? msg : undefined, reason: on && !ad ? why.code : undefined, reasonText: on && !ad ? reasonInput(why).text : undefined }); if (r.ok && r.warn) { setNote(""); setMsg(""); setWhy({ code: "", text: "" }); setAgree(false); setErr(T["warn.notify"]); } else if (r.ok) { setNote(""); setMsg(""); setWhy({ code: "", text: "" }); setAgree(false); dlg.current?.close(); } else setErr(T[`err.${r.error}`]); }); }}>
          <div className="td-mh"><h2 id="td-pub-t">{T.title}</h2>
            <button type="button" className="td-ib" aria-label={T.close} onClick={() => dlg.current?.close()}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button></div>
          <div className="td-mb">
          <dl className="td-math">
            <div><dt>{T.item}</dt><dd>{itemName}</dd></div>
            <div><dt>{T.ver}</dt><dd className="sd-num">{version}</dd></div>
          </dl>
          <label className="td-f"><span>{T.eff}</span>
            <input type="date" className="sd-input sd-num" value={eff} onChange={(e) => setEff(e.target.value)} required />
            <small>{T.effHint}</small></label>
          <label className="td-f"><span>{T.note} <b className="td-req">{T.req}</b></span>
            <textarea className="sd-input td-ta" rows={4} maxLength={500} value={note} placeholder={T.ph} onChange={(e) => setNote(e.target.value)} required />
            <small>{T.hint}</small></label>
          <div className="td-f" role="radiogroup" aria-label={T["nt.label"]}><span>{T["nt.label"]}</span>
            <div className="td-nt">
              <label className="td-nt-opt"><input type="radio" name="nt" checked={!nt} onChange={() => setNt(false)} /><span><b>{T["nt.none"]}</b><small>{T["nt.noneHint"]}</small></span></label>
              <label className={`td-nt-opt${can7 ? "" : " off"}`}><input type="radio" name="nt" checked={nt && can7} disabled={!can7} onChange={() => setNt(true)} /><span><b>{T["nt.yes"]}</b><small>{can7 ? T["nt.yesHint"] : T["nt.off"].replace("{d}", "7").replace("{on}", earliest(7))}</small></span></label>
            </div>
            {nt && can7 && (
              <div className="td-nt-more">
                <dl className="td-math">
                  <div><dt>{T["nt.to"]}</dt><dd className="sd-num">{T["nt.toV"].replace("{n}", consenters.toLocaleString(lang === "en" ? "en-US" : "ko-KR"))}</dd></div>
                  <div><dt>{T["nt.when"]}</dt><dd className="sd-num">{sch?.ok ? T["nt.whenV"].replace("{at}", fmt(sch.at)).replace("{d}", String(Math.round((Date.parse(eff) - Date.parse(new Date(sch.at.getTime() + 9 * 3600_000).toISOString().slice(0, 10))) / 86400_000))) : T["nt.off"].replace("{d}", String(days)).replace("{on}", earliest(days))}</dd></div>
                  <div><dt>{T["nt.how"]}</dt><dd>{T["nt.howV"].replace("{site}", site)}</dd></div>
                </dl>
                <label className="td-agree" style={{ background: "transparent", padding: 0 }}><input type="checkbox" checked={unf} onChange={(e) => setUnf(e.target.checked)} /><span>{T["nt.unf"]} <span className="sd-muted">{T["nt.unfHint"].replace("{on}", earliest(30))}</span></span></label>
                {!ad && <ReasonField value={why} onChange={setWhy} T={T.why} />}
                <label className="td-f"><span>{T["nt.msg"]}</span>
                  <textarea className="sd-input td-ta" rows={4} maxLength={3000} value={msg} placeholder={T["nt.msgPh"]} onChange={(e) => setMsg(e.target.value)} />
                  <small>{T["nt.msgHint"]}</small></label>
                <NoticePreview ws={ws} textId={textId} message={msg} reason={reasonInput(why)} effectiveOn={eff} lang={lang} T={{ ...T.pv, label: T["nt.pv"] }} />
                <p className="td-tiny">{T["nt.foot"]}</p>
              </div>)}
            {privacy && <small className="td-err">{T["nt.privacy"]}</small>}
            <small>{T["nt.saved"]}</small>
          </div>
          <label className="td-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>{T.agree}</span></label>
          {liveNote && <p className="td-tiny">{liveNote}</p>}
          {err && <p className="td-err" role="alert">{err}</p>}
          </div>
          <div className="td-dact"><button type="button" className="sd-btn ghost" onClick={() => dlg.current?.close()}>{T.cancel}</button>
            <button type="submit" className="sd-btn" disabled={busy || !ok}>{on ? T.btnNotify : T.btn}</button></div>
        </form>
      </dialog>
    </>
  );
}
