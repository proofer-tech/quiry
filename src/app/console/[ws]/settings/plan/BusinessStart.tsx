"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { t, type Locale } from "@/lib/i18n";
import { BUSINESS_PLUS } from "@/lib/credit-pricing";
import { BIZ_KEY } from "@/lib/biz-resume";
import PayDialog, { PaySum, PayField, PayCheck } from "./PayDialog";
import { startBusinessSignupAction, startBusinessCharge, startBusinessWithCardAction } from "./card-actions";

// Free 의 Business+ 시작하기. 금액은 요금표(credit-pricing)에서 읽는다. 등록 결제창으로 나가며 남긴 표시가 있고 카드와 동의 기록이 있으면(resume) 돌아온 것이므로 첫 결제를 한 번 시작하고,
// 통보로 Business 가 켜질 때까지 화면을 새로 고친다(켜지면 이 컴포넌트는 사라진다).
const KNOWN = ["flag_off", "forbidden", "already_business", "consent_required", "invalid_buyer", "no_card", "failed"];
export default function BusinessStart({ locale, ws, resume, card = null, usingPacks = false, onClose }: { locale: Locale; ws: string; resume: boolean; card?: { name: string | null; mask: string | null } | null; usingPacks?: boolean; onClose?: () => void }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const n = (v: number) => v.toLocaleString(locale === "en" ? "en-US" : "ko-KR");
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [paying, setPaying] = useState(resume);
  const [useCard, setUseCard] = useState(!!card && !resume); // 등록한 카드가 있으면 그 카드로 바로 결제하는 화면으로 연다
  const [unknown, setUnknown] = useState(false);
  const lock = useRef(false); // 두 번 누름은 요청 한 번(상태 갱신 전에 들어오는 클릭도 막는다)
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
    if (!paying && !unknown) return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [paying, unknown, router]);

  const payWithCard = async () => {
    if (lock.current) return;
    setErr("");
    if (!agree) return setErr(T("settings.plan.biz.err.consent_required"));
    lock.current = true; setBusy(true);
    try {
      const r = await startBusinessWithCardAction(ws, agree);
      if (r.ok) { setPaying(true); return; }
      if (r.error === "unknown") { setUnknown(true); return; }
      if (r.error === "no_card") setUseCard(false); // 카드가 없어졌으면 등록 흐름으로 이어진다
      fail(r.error === "failed" || r.error === "not_available" ? "failed" : r.error, "settings.plan.biz.err.");
    } catch { fail("failed"); }
    lock.current = false; setBusy(false);
  };

  const go = async () => {
    setErr("");
    if (!agree) return setErr(T("settings.plan.biz.err.consent_required"));
    setBusy(true);
    try {
      const r = await startBusinessSignupAction(ws, name, phone, agree);
      if (r.ok) { sessionStorage.removeItem("quiry.pack.start"); sessionStorage.setItem(BIZ_KEY, String(Date.now())); window.location.href = r.payurl; return; }
      fail(r.error);
    } catch { fail("other"); }
    setBusy(false);
  };

  if (resume && !paying) return <div className="q-note" role="alert" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}><span>{err}</span><button type="button" className="q-btn" onClick={charge}>{T("settings.plan.biz.retry")}</button></div>;
  if (unknown) return <div className="q-note" role="status"><b>{T("settings.plan.biz.unknown")}</b> {T("settings.plan.biz.unknownBody")}</div>;
  if (paying) return <div className="q-note" role="status"><b>{T("settings.plan.biz.paying")}</b> {T("settings.plan.biz.payingBody")}</div>;
  const sum = <>
      <PaySum rows={[[T("settings.plan.biz.supply"), T("settings.plan.won", { n: n(BUSINESS_PLUS.supply) })], [T("settings.plan.biz.vat"), T("settings.plan.won", { n: n(vat) })], [T("settings.plan.biz.next"), next]]} total={[T("settings.plan.biz.total"), T("settings.plan.won", { n: n(BUSINESS_PLUS.total) })]} />
      <p className="q-pd-tip">{T(useCard ? "settings.plan.biz.monthlyCard" : "settings.plan.biz.monthly")} {T("settings.plan.biz.cancelHow")}{usingPacks && <> {T("settings.plan.biz.packEnd")}</>}</p>
    </>;
  const consent = <><p className="q-pd-tip">{T("settings.plan.biz.refund")}</p><PayCheck checked={agree} onChange={setAgree}>{T("settings.plan.biz.consent")} <Link className="q-link" href="/terms" target="_blank">{T("settings.plan.terms")}</Link></PayCheck></>;
  if (useCard && card) return (
    <PayDialog locale={locale} title={T("settings.plan.biz.title")} busy={busy} err={err} onClose={() => onClose?.()}
      acts={<>
        <button type="button" className="q-btn outline" disabled={busy} onClick={() => { setErr(""); setUseCard(false); }}>{T("settings.plan.biz.otherCard")}</button>
        <button type="button" className="q-btn" disabled={busy || !agree} onClick={payWithCard}>{T(busy ? "settings.plan.biz.paying2" : "settings.plan.biz.payCard")}</button>
      </>}>
      {sum}
      <p className="q-pd-tip"><b>{T("settings.plan.biz.cardLabel")}</b> {[card.name, card.mask].filter(Boolean).join(" ")}</p>
      {consent}
    </PayDialog>
  );
  return (
    <PayDialog locale={locale} title={T("settings.plan.biz.title")} busy={busy} err={err} onClose={() => onClose?.()}
      acts={<>
        <button type="button" className="q-btn outline" disabled={busy} onClick={onClose}>{T("settings.plan.cancel")}</button>
        <button type="button" className="q-btn" disabled={busy || !agree || !name.trim() || !phone.trim()} onClick={go}>{T(busy ? "settings.plan.biz.going" : "settings.plan.biz.go")}</button>
      </>}>
      {sum}
      <PayField label={T("settings.plan.biz.name")} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      <PayField label={T("settings.plan.phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" value={phone} onChange={(e) => setPhone(e.target.value)}
        hint={<>{T("settings.plan.phoneHint")} <Link className="q-link" href="/privacy" target="_blank">{T("settings.plan.privacy")}</Link></>} />
      {consent}
    </PayDialog>
  );
}
