"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { t, type Locale } from "@/lib/i18n";
import { BUSINESS_PLUS } from "@/lib/credit-pricing";
import { startBusinessSignupAction, startBusinessCharge } from "./card-actions";

// Free 의 Business+ 시작하기. 금액은 요금표(credit-pricing)에서 읽는다. 등록 결제창으로 나가며 남긴 표시가 있고 카드와 동의 기록이 있으면(resume) 돌아온 것이므로 첫 결제를 한 번 시작하고,
// 통보로 Business 가 켜질 때까지 화면을 새로 고친다(켜지면 이 컴포넌트는 사라진다).
export const BIZ_KEY = "quiry.biz.start"; // 카드 등록 결제창으로 나간 시각(ms)
const KNOWN = ["flag_off", "forbidden", "already_business", "consent_required", "invalid_buyer"];
export default function BusinessStart({ locale, ws, resume, onClose }: { locale: Locale; ws: string; resume: boolean; onClose?: () => void }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const n = (v: number) => v.toLocaleString(locale === "en" ? "en-US" : "ko-KR");
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [paying, setPaying] = useState(resume);
  const started = useRef(false);
  const vat = BUSINESS_PLUS.total - BUSINESS_PLUS.supply;
  const d = new Date(); d.setMonth(d.getMonth() + 1);
  const next = d.toLocaleDateString(locale === "en" ? "en-US" : "ko-KR", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Seoul" });
  const fail = (e: string, pre = "settings.plan.biz.err.") => setErr(T(`${pre}${KNOWN.includes(e) ? e : "other"}`));

  const charge = async () => {
    setErr(""); setPaying(true);
    try { const r = await startBusinessCharge(ws); if (!r.ok) { setPaying(false); setErr(T(`settings.plan.biz.err.${KNOWN.includes(r.error) ? r.error : "failed"}`)); } }
    catch { setPaying(false); setErr(T("settings.plan.biz.err.failed")); }
  };
  useEffect(() => {
    if (!resume || started.current) return;
    started.current = true; charge(); // eslint-disable-line react-hooks/exhaustive-deps
  }, [resume]);
  useEffect(() => {
    if (!paying) return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [paying, router]);

  const go = async () => {
    setErr("");
    if (!agree) return setErr(T("settings.plan.biz.err.consent_required"));
    setBusy(true);
    try {
      const r = await startBusinessSignupAction(ws, name, phone, agree);
      if (r.ok) { sessionStorage.setItem(BIZ_KEY, String(Date.now())); window.location.href = r.payurl; return; }
      fail(r.error);
    } catch { fail("other"); }
    setBusy(false);
  };

  if (resume && !paying) return <div className="q-note" role="alert" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}><span>{err}</span><button type="button" className="q-btn" onClick={charge}>{T("settings.plan.biz.retry")}</button></div>;
  if (paying) return <div className="q-note" role="status"><b>{T("settings.plan.biz.paying")}</b> {T("settings.plan.biz.payingBody")}</div>;
  return (
    <div className="q-note" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <b>{T("settings.plan.biz.title")}</b>
      <div className="q-num">
        <div>{T("settings.plan.biz.supply")} {T("settings.plan.won", { n: n(BUSINESS_PLUS.supply) })}</div>
        <div>{T("settings.plan.biz.vat")} {T("settings.plan.won", { n: n(vat) })}</div>
        <div><b>{T("settings.plan.biz.total")} {T("settings.plan.won", { n: n(BUSINESS_PLUS.total) })}</b></div>
      </div>
      <p style={{ margin: 0 }}>{T("settings.plan.biz.monthly")} {T("settings.plan.biz.next", { date: next })}</p>
      <p className="q-muted" style={{ margin: 0 }}>{T("settings.plan.biz.cancelHow")}</p>
      <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <span>{T("settings.plan.biz.name")}</span>
        <input className="q-in" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <span>{T("settings.plan.phone")}</span>
        <input className="q-in" type="tel" inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <small className="q-muted">{T("settings.plan.phoneHint")} <Link className="q-link" href="/privacy" target="_blank">{T("settings.plan.privacy")}</Link></small>
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
        <span>{T("settings.plan.biz.consent")} <Link className="q-link" href="/terms" target="_blank">{T("settings.plan.terms")}</Link></span>
      </label>
      {err && <p role="alert" style={{ color: "var(--danger, #c0392b)", margin: 0 }}>{err}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="q-btn" disabled={busy || !agree || !name.trim() || !phone.trim()} onClick={go}>{T(busy ? "settings.plan.biz.going" : "settings.plan.biz.go")}</button>
        <button type="button" className="q-btn outline" disabled={busy} onClick={onClose}>{T("settings.plan.cancel")}</button>
      </div>
    </div>
  );
}
