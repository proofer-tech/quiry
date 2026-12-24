"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { quiry } from "@/components/embed/quiry";
import { t, type Locale } from "@/lib/i18n";
import { PACKS, payWaitState, type PayWait, CREDIT_EXPIRY_YEARS, REFUND_DAYS, AUTO_CHARGE } from "@/lib/credit-pricing";
import { startCheckout, checkPayment, chargeCredits, turnOnAutoCharge, turnOffAutoCharge } from "./card-actions";

// 충전 묶음은 src/lib/credit-pricing.ts 표에서 읽는다. 결제 플래그(payEnabled)가 꺼져 있으면 지금처럼 도입 문의 안내로 이어진다.
// cardPay 가 있으면(BUSINESS_PAY_ENABLED 와 PAYAPP_ENABLED 가 모두 켜진 서버가 준다) 등록한 카드 결제와 자동 충전이 열린다. null 이면 결제창 결제만 남고 자동 충전은 안내 문구만 보인다.
export type CardPay = { card: boolean; autoPack: string | null; paused: boolean };
const perTenK = (won: number, credits: number) => Math.round((won / credits) * 10000);
const WAIT_KEY = "quiry.charge.wait"; // {at: 결제창으로 나간 시각(ms), id: 결제 행 id}. 돌아오면 행 상태로 지급을 확인한다
const WAIT_MS = 120_000; // ponytail: 3분 뒤에는 새로 고침을 멈추고 안내만 둔다. 통보가 늦으면 사용자가 다시 연다
export default function ChargePanel({ locale, ws, payEnabled, isOwner, canCharge, balance, cardPay = null }: { locale: Locale; ws: string; payEnabled: boolean; isOwner: boolean; canCharge: boolean; balance: number; cardPay?: CardPay | null }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const n = (v: number) => v.toLocaleString(locale === "en" ? "en-US" : "ko-KR");
  const router = useRouter();
  const [pick, setPick] = useState(0);
  const [closed, setClosed] = useState(false);
  const [step, setStep] = useState(false);
  const [phone, setPhone] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [method, setMethod] = useState<"card" | "window">("card");
  const [armed, setArmed] = useState(0);
  const [autoStep, setAutoStep] = useState(false);
  const [autoAgree, setAutoAgree] = useState(false);
  const [autoErr, setAutoErr] = useState("");
  const [autoBusy, setAutoBusy] = useState(false);
  const [wait, setWait] = useState<"" | PayWait>("");
  const p = PACKS[pick];

  // 결제창에서 돌아오면(요금제 화면이 새로 열림) 결제 행 상태를 읽는다. paid 이면 잔액을 새로 읽고, requested 이면 시간이 다 될 때까지 계속 읽는다.
  useEffect(() => {
    let at = 0, id = "";
    try { const w = JSON.parse(sessionStorage.getItem(WAIT_KEY) || "null"); at = Number(w?.at) || 0; id = String(w?.id || ""); } catch { /* 옛 형식 */ }
    if (!at || !id || Date.now() - at > 30 * 60_000) { sessionStorage.removeItem(WAIT_KEY); return; }
    let stop = false, timer: ReturnType<typeof setTimeout>;
    setWait("checking");
    const tick = async () => {
      let status: string | null = null;
      try { const r = await checkPayment(ws, id); if (r.ok) status = r.status; else if (r.error === "not_found" || r.error === "forbidden") { sessionStorage.removeItem(WAIT_KEY); setWait(""); return; } } catch { /* 일시 오류는 다음 주기에 다시 */ }
      if (stop) return;
      const s = payWaitState(status, Date.now() - at, WAIT_MS + 60_000);
      setWait(s);
      if (s === "checking") { timer = setTimeout(tick, 5000); return; }
      sessionStorage.removeItem(WAIT_KEY);
      if (s === "done") router.refresh();
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [router, ws, armed]);

  const useCard = !!cardPay?.card && method === "card"; // 카드가 있으면 등록한 카드가 기본이다
  const pay = () => { if (!payEnabled && !cardPay?.card) setClosed(true); else setStep(true); };
  const goCard = async () => {
    setErr("");
    if (!agree) return setErr(T("settings.plan.err.consent_required"));
    setBusy(true);
    try {
      const r = await chargeCredits(ws, p.code, agree);
      if (r.ok) { sessionStorage.setItem(WAIT_KEY, JSON.stringify({ at: Date.now(), id: r.paymentId })); setStep(false); setArmed((x) => x + 1); setBusy(false); return; }
      setErr(T(`settings.plan.err.${["flag_off", "forbidden", "no_card", "in_progress", "consent_required"].includes(r.error) ? r.error : "card_other"}`));
    } catch { setErr(T("settings.plan.err.card_other")); }
    setBusy(false);
  };
  const autoOn = !!cardPay?.autoPack && !cardPay.paused;
  const autoFlip = async () => {
    setAutoErr("");
    if (autoOn) {
      setAutoBusy(true);
      try { const r = await turnOffAutoCharge(ws); if (r.ok) { window.location.reload(); return; } setAutoErr(T("settings.plan.auto.err.other")); } catch { setAutoErr(T("settings.plan.auto.err.other")); }
      setAutoBusy(false);
    } else setAutoStep(true);
  };
  const autoGo = async () => {
    setAutoErr("");
    if (!autoAgree) return setAutoErr(T("settings.plan.auto.err.consent_required"));
    setAutoBusy(true);
    try {
      const r = await turnOnAutoCharge(ws, p.code, autoAgree);
      if (r.ok) { window.location.reload(); return; }
      setAutoErr(T(`settings.plan.auto.err.${["flag_off", "forbidden", "no_card", "business_required", "consent_required"].includes(r.error) ? r.error : "other"}`));
    } catch { setAutoErr(T("settings.plan.auto.err.other")); }
    setAutoBusy(false);
  };
  const go = async () => {
    setErr("");
    if (!agree) return setErr(T("settings.plan.err.consent_required"));
    setBusy(true);
    try {
      const r = await startCheckout(ws, p.code, phone, agree);
      if (r.ok) { sessionStorage.setItem(WAIT_KEY, JSON.stringify({ at: Date.now(), id: r.paymentId })); window.location.href = r.payurl; return; }
      setErr(T(`settings.plan.err.${["flag_off", "forbidden", "business_required", "invalid_phone", "consent_required"].includes(r.error) ? r.error : "other"}`));
    } catch { setErr(T("settings.plan.err.other")); }
    setBusy(false);
  };
  const blocked = (payEnabled || !!cardPay) && (!isOwner || !canCharge);
  return (
    <>
      {wait && (
        <div className="q-note" role="status">
          <b>{T(wait === "done" ? "settings.plan.checked" : wait === "failed" ? "settings.plan.payFailed" : wait === "cancelled" ? "settings.plan.payCancelled" : "settings.plan.checking")}</b>
          {(wait === "checking" || wait === "slow") && <> {T(wait === "slow" ? "settings.plan.checkingSlow" : "settings.plan.checkingBody")}</>}
        </div>
      )}
      <div className="q-tiers" role="radiogroup" aria-label={T("settings.plan.chargeAria")}>
        {PACKS.map((x, i) => (
          <label key={x.code} className="q-tier">
            <input type="radio" name="pk" checked={pick === i} onChange={() => setPick(i)} />
            <span className="tn"><b>{T(`settings.plan.${x.code}`)}{x.off > 0 && <em className="off">{T("settings.plan.off", { n: x.off })}</em>}</b><small>{T(`settings.plan.${x.code}s`)}</small></span>
            <span className="tp q-num">{x.list && <s>{T("settings.plan.won", { n: n(x.list) })}</s>}<b>{T("settings.plan.won", { n: n(x.supply) })}</b><small>{T("settings.plan.vatNote")} · {T("settings.plan.perTenK", { n: n(perTenK(x.supply, x.credits)) })}</small></span>
          </label>
        ))}
      </div>
      <div className="q-swrow ac">
        <span className="ac-ava" aria-hidden="true"><img src="/avatars/otter.webp" alt="" /></span>
        <div className="t"><b>{T("settings.plan.auto")}</b><span>{cardPay ? T(autoOn ? "settings.plan.auto.on" : cardPay.card ? "settings.plan.auto.off" : "settings.plan.auto.noCard", { pack: T(`settings.plan.${cardPay.autoPack ?? PACKS[0].code}`), pct: AUTO_CHARGE.pct }) : payEnabled ? T("settings.plan.autoClosed") : T("settings.plan.autoBody")}</span></div>
        {cardPay && isOwner && cardPay.card && !(cardPay.paused) && <label className="q-sw"><input type="checkbox" checked={autoOn} disabled={autoBusy || autoStep} onChange={autoFlip} /><span className="q-sw-t" /><span className="sr-only">{T("settings.plan.autoAria")}</span></label>}
        {cardPay && isOwner && !cardPay.card && <a className="q-btn outline xs" href="#billing" style={{ flex: "none" }}>{T("settings.plan.auto.register")}</a>}
      </div>
      {cardPay?.paused && (
        <div className="q-note warn" role="status" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span><b>{T("settings.plan.auto.pausedTitle")}</b> {T("settings.plan.auto.pausedBody")}</span>
          {isOwner && !autoStep && <div><button type="button" className="q-btn outline" onClick={() => setAutoStep(true)}>{T("settings.plan.auto.resume")}</button></div>}
        </div>
      )}
      {cardPay && !isOwner && <p className="q-muted">{T("settings.plan.ownerOnly")}</p>}
      {autoStep && cardPay && isOwner && (
        <div className="q-note" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <b>{T("settings.plan.auto.askTitle")}</b>
          <div className="q-num">
            <div>{T("settings.plan.auto.pack")} {T(`settings.plan.${p.code}`)} ({n(p.credits)})</div>
            <div>{T("settings.plan.auto.when")} {T("settings.plan.auto.whenVal", { pct: AUTO_CHARGE.pct })}</div>
            <div>{T("settings.plan.auto.limit")} {T("settings.plan.auto.limitVal", { n: AUTO_CHARGE.monthly })}</div>
            <div><b>{T("settings.plan.auto.amount")} {T("settings.plan.won", { n: n(p.total) })} ({T("settings.plan.auto.vatIn")})</b></div>
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <input type="checkbox" checked={autoAgree} onChange={(e) => setAutoAgree(e.target.checked)} style={{ marginTop: 3 }} />
            <span>{T("settings.plan.auto.consent", { pct: AUTO_CHARGE.pct, limit: AUTO_CHARGE.monthly, total: n(p.total) })}</span>
          </label>
          {autoErr && <p role="alert" style={{ color: "var(--danger, #c0392b)", margin: 0 }}>{autoErr}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="q-btn" disabled={autoBusy || !autoAgree} onClick={autoGo}>{T("settings.plan.auto.turnOn")}</button>
            <button type="button" className="q-btn outline" disabled={autoBusy} onClick={() => { setAutoStep(false); setAutoErr(""); }}>{T("settings.plan.cancel")}</button>
          </div>
        </div>
      )}
      {!autoStep && autoErr && <p role="alert" style={{ color: "var(--danger, #c0392b)", margin: 0 }}>{autoErr}</p>}
      {blocked && <div className="q-note" role="status">{T(!isOwner ? "settings.plan.ownerOnly" : "settings.plan.needBiz")}</div>}
      {step && !blocked && (
        <div className="q-note" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <b>{T("settings.plan.chkTitle")}</b>
          <div className="q-num">
            <div>{T("settings.plan.chkSupply")} {T("settings.plan.won", { n: n(p.supply) })}</div>
            <div>{T("settings.plan.chkVat")} {T("settings.plan.won", { n: n(p.vat) })}</div>
            <div><b>{T("settings.plan.chkTotal")} {T("settings.plan.won", { n: n(p.total) })}</b></div>
          </div>
          {cardPay?.card && (
            <div role="radiogroup" aria-label={T("settings.plan.method")} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ display: "flex", gap: 8 }}><input type="radio" name="pm" checked={method === "card"} onChange={() => setMethod("card")} /><span>{T("settings.plan.method.card")}</span></label>
              {payEnabled && <label style={{ display: "flex", gap: 8 }}><input type="radio" name="pm" checked={method === "window"} onChange={() => setMethod("window")} /><span>{T("settings.plan.method.window")}</span></label>}
            </div>
          )}
          {!useCard && <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span>{T("settings.plan.phone")}</span>
            <input className="q-in" type="tel" inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <small className="q-muted">{T("settings.plan.phoneHint")} <Link className="q-link" href="/privacy" target="_blank">{T("settings.plan.privacy")}</Link></small>
          </label>}
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
            <span>{T("settings.plan.consent", { years: CREDIT_EXPIRY_YEARS, days: REFUND_DAYS })}{" "}
              <Link className="q-link" href="/terms" target="_blank">{T("settings.plan.terms")}</Link>{" · "}
              <Link className="q-link" href="/docs/plan-credits" target="_blank">{T("settings.plan.help")}</Link></span>
          </label>
          {err && <p role="alert" style={{ color: "var(--danger, #c0392b)", margin: 0 }}>{err}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="q-btn" disabled={busy || !agree || (!useCard && !phone.trim())} onClick={useCard ? goCard : go}>{useCard ? T(busy ? "settings.plan.going" : "settings.plan.goCard", { n: n(p.total) }) : T(busy ? "settings.plan.going" : "settings.plan.go")}</button>
            <button type="button" className="q-btn outline" disabled={busy} onClick={() => { setStep(false); setErr(""); }}>{T("settings.plan.cancel")}</button>
          </div>
        </div>
      )}
      <div className="q-payrow"><p className="q-muted">{T("settings.plan.refundNote")}</p><button type="button" className="q-btn" disabled={blocked || step} onClick={pay}>{T("settings.plan.pay")}</button></div>
      {closed && (
        <div className="q-note" role="status">
          {T("settings.plan.payClosed")}{" "}
          <button type="button" className="q-link" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot: "settings-plan-charge" })}>{T("settings.plan.payInquire")}</button>
        </div>
      )}
    </>
  );
}
