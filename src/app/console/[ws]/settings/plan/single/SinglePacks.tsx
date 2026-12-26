"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { quiry } from "@/components/embed/quiry";
import Icon from "@/components/console/Icon";
import PackName, { type PackApp } from "@/components/PackName";
import { useEscape } from "@/hooks/useEscape";
import { t, type Locale } from "@/lib/i18n";
import { BUSINESS_PRICE_WON, type AppPack } from "@/lib/plan-table";
import { cartOf, askMessage, payingNext, type Cart } from "@/lib/pack-cart";
import PayDialog, { PaySum, PayField, PayCheck } from "../PayDialog";
import { startPackSignupAction, chargePacksAction, removePacksAction, undoRemovePacksAction } from "../card-actions";

const FEATURES: Record<PackApp, number> = { chat: 2, send: 2, form: 2, term: 2, link: 1 };
const COLOR: Record<PackApp, [string, string]> = { chat: ["#EEF2FF", "#344FE0"], send: ["#FFF1E8", "#C2410C"], form: ["#E8F6F7", "#0E7581"], term: ["#F1F7E6", "#4D7C0F"], link: ["#E6F4FC", "#0A7BC4"] };
export const PACK_KEY = "quiry.pack.start"; // 카드 등록 결제창으로 나가기 전에 남기는 표시 {packs, expected, consentId, at}. 요금제 화면의 PackResume 이 읽는다.
const KNOWN = ["flag_off", "forbidden", "consent_required", "invalid_buyer", "not_available", "unknown", "no_card", "failed"];
export type PackPayInfo = { open: boolean; isOwner: boolean; hasCard: boolean; today: string; renew: string | null; anchor: number | null };
type Tr = (k: string, v?: Record<string, string | number>) => string;

// 개별팩 카드 다섯 개와 담기 드로어. 가격과 크레딧은 plan-table 에서 받은 packs 에서만 읽고, 결제 금액은 서버가 다시 계산해 다르면 청구하지 않는다.
// 결제가 열려 있으면(pay.open) 드로어 마지막 버튼이 결제 확인 팝업(PayDialog)을 열고, 닫혀 있으면 담은 팩과 금액을 실은 문의를 연다.
export default function SinglePacks({ locale, ws, packs, on, removing = [], pay }: { locale: Locale; ws: string; packs: AppPack[]; on: string[]; removing?: string[]; pay: PackPayInfo }) {
  const T: Tr = (k, v) => t(locale, k, v);
  const n = (v: number) => v.toLocaleString(locale === "en" ? "en-US" : "ko-KR");
  const [picks, setPicks] = useState<string[]>([]);
  const [view, setView] = useState<"closed" | "open" | "pay">("closed");
  const cartBtn = useRef<HTMLButtonElement>(null);
  const c = cartOf(packs, on, picks, pay.today, pay.renew, pay.anchor, BUSINESS_PRICE_WON);
  const put = (code: string) => { setPicks((s) => (s.includes(code) ? s : [...s, code])); setView("open"); };
  const out = (code: string) => setPicks((s) => s.filter((x) => x !== code));
  return (
    <div className="q-sec first">
      <div className="q-sech"><h2>{T("settings.plan.single.pick")}</h2><button ref={cartBtn} type="button" className="q-btn outline q-cartb" onClick={() => setView("open")}>{T("settings.plan.cart.open")} <span className="n q-num">{picks.length}</span></button></div>
      <div className="q-packs">
        {packs.map((p) => {
          const app = p.code as PackApp, used = on.includes(p.code), picked = picks.includes(p.code), [bg, fg] = COLOR[app];
          return (
            <article key={p.code} className={`q-pl${used || picked ? " on" : ""}`} id={`pack-${p.code}`}>
              <div className="q-pl-t"><h3><PackName app={app} /></h3>{used ? <span className="q-chip">{T("settings.plan.using")}</span> : <span className="q-pk-app" style={{ background: bg, color: fg }}>{T(`settings.plan.single.${p.code}.app`)}</span>}</div>
              <div className="q-pl-p"><b className="q-num">{T("settings.plan.won", { n: n(p.price_won) })}</b><span>{T("settings.plan.bizPriceSub")}</span></div>
              <p className="q-pl-for">{T(`settings.plan.single.${p.code}.for`)}</p>
              <ul>
                <li><Icon name="check" /><span>{T("settings.plan.single.credit", { n: n(Math.round(p.monthly_credits / 10000)) })}<small className="q-muted">{T(`settings.plan.single.${p.code}.sub`)}</small></span></li>
                <li><Icon name="check" /><span>{T("settings.plan.single.contacts")}</span></li>
                {Array.from({ length: FEATURES[app] }, (_, i) => <li key={i}><Icon name="check" /><span>{T(`settings.plan.single.${p.code}.f${i + 1}`)}</span></li>)}
              </ul>
              {used ? <button type="button" className="q-btn outline" disabled>{T("settings.plan.current")}</button>
                : picked ? <button type="button" className="q-btn got" onClick={() => setView("open")}><Icon name="check" /> {T("settings.plan.single.picked")}</button>
                : <button type="button" className="q-btn" onClick={() => put(p.code)}>{T("settings.plan.single.add")}</button>}
            </article>
          );
        })}
      </div>
      <div className="q-bundle"><p>{T("settings.plan.single.bundle", { biz: n(BUSINESS_PRICE_WON) })}</p><Link className="q-btn outline" href={`/console/${ws}/settings/plan#plans`}>{T("settings.plan.single.toBiz")}</Link></div>
      <p className="q-muted">{T("settings.plan.single.note")}</p>
      {view === "open" && <Drawer locale={locale} ws={ws} packs={packs} on={on} removing={removing} picks={picks} c={c} pay={pay} T={T} n={n} put={put} out={out} onPay={() => setView("pay")} onClose={() => { setView("closed"); cartBtn.current?.focus(); }} />}
      {view === "pay" && <PackPay locale={locale} ws={ws} packs={packs} on={on} picks={picks} c={c} pay={pay} T={T} n={n} onClose={() => setView("open")} onDone={() => { setPicks([]); setView("closed"); }} />}
    </div>
  );
}

const fmtDate = (locale: Locale, s: string) => { const [y, m, d] = s.split("-").map(Number); return locale === "en" ? new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : `${y}년 ${m}월 ${d}일`; };
const fmtMd = (locale: Locale, s: string) => { const [, m, d] = s.split("-").map(Number); return locale === "en" ? new Date(Date.UTC(2000, m - 1, d)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : `${m}월 ${d}일`; };
const FOCUSABLE = "button:not([disabled]),input:not([disabled]),a[href]";
function Drawer({ locale, ws, packs, on, removing, picks, c, pay, T, n, put, out, onPay, onClose }: { locale: Locale; ws: string; packs: AppPack[]; on: string[]; removing: string[]; picks: string[]; c: Cart; pay: PackPayInfo; T: Tr; n: (v: number) => string; put: (c: string) => void; out: (c: string) => void; onPay: () => void; onClose: () => void }) {
  const id = useId(), box = useRef<HTMLElement>(null), router = useRouter();
  const [busy, setBusy] = useState(false);
  // 소유자만 누른다. 서버(removePacksAction)도 소유자가 아니면 거절한다.
  const toggle = async (code: string, undo: boolean) => { setBusy(true); try { await (undo ? undoRemovePacksAction : removePacksAction)(ws, [code]); router.refresh(); } finally { setBusy(false); } };
  useEscape(onClose);
  // PayDialog 와 같다: 열면 닫기 버튼으로 포커스가 가고, Tab 은 안에서만 돌며, 닫으면 열었던 곳으로 돌아간다(담기 버튼은 사라지므로 부모가 담은 개별팩 버튼으로 돌린다).
  useEffect(() => {
    const el = box.current;
    el?.querySelector<HTMLElement>(".q-icon-btn")?.focus();
    const keep = (e: FocusEvent) => { if (el && e.target instanceof Node && !el.contains(e.target)) el.querySelector<HTMLElement>(FOCUSABLE)?.focus(); };
    document.addEventListener("focusin", keep);
    return () => document.removeEventListener("focusin", keep);
  }, []);
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const l = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (!l.length) return;
    const a = document.activeElement, first = l[0], last = l[l.length - 1];
    if (e.shiftKey && (a === first || !box.current?.contains(a))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (a === last || !box.current?.contains(a))) { e.preventDefault(); first.focus(); }
  };
  const man = (cr: number) => T("settings.plan.cart.creditsV", { n: locale === "en" ? n(cr) : String(cr / 10000) });
  const by = (l: string[]) => packs.filter((p) => l.includes(p.code));
  const rows = [...by(on).map((p) => ({ p, using: true })), ...by(picks).map((p) => ({ p, using: false }))];
  const more = packs.filter((p) => !on.includes(p.code) && !picks.includes(p.code));
  const some = picks.length > 0, over = some && c.gap <= 0, near = some && c.gap > 0 && c.gap <= 10000;
  const crM = Math.round(c.credits / 10000), diff = crM - 100;
  const ask = () => { onClose(); (quiry()?.open as ((o: { spot: string; message?: string }) => void) | undefined)?.({ spot: `settings-plan-pack:${picks.join("+")}:${n(c.total)}`, message: askMessage(T, on, picks, T("settings.plan.won", { n: n(c.total) })) }) };
  const date = (s: string) => fmtDate(locale, s), md = (s: string) => fmtMd(locale, s);
  const todayM = Number(pay.today.slice(5, 7)), nextMonth = todayM === 12 ? 1 : todayM + 1;
  return (
    <>
      <div className="q-scrim" onClick={onClose} aria-hidden="true" />
      <section ref={box} className="q-dr" role="dialog" aria-modal="true" aria-labelledby={id} onKeyDown={trap}>
        <header className="q-dialog-head"><h2 id={id}>{T("settings.plan.cart.title")}</h2><button type="button" className="q-icon-btn" aria-label={t(locale, "common.close")} onClick={onClose}><Icon name="x" /></button></header>
        {!rows.length && <div className="q-dr-no">{T("settings.plan.cart.emptyA")}<br />{T("settings.plan.cart.emptyB")}</div>}
        {rows.length > 0 && (
          <ul className="q-dr-l">
            {rows.map(({ p, using }) => (
              <li key={p.code}>
                <span className="nm"><b><PackName app={p.code as PackApp} /></b><small>{using && removing.includes(p.code) ? `${T("settings.plan.cart.reserved")}` : ""}{using && removing.includes(p.code) ? ". " : ""}{T(using ? "settings.plan.cart.using" : "settings.plan.cart.row", { n: locale === "en" ? n(p.monthly_credits) : p.monthly_credits / 10000 })}</small></span>
                <span className="q-num">{T("settings.plan.won", { n: n(p.price_won) })}</span>
                {using && pay.open && pay.isOwner && (removing.includes(p.code)
                  ? <button type="button" className="q-btn ghost xs" disabled={busy} aria-label={T("settings.plan.cart.unreserveAria", { app: p.code })} onClick={() => toggle(p.code, true)}>{T("settings.plan.cart.unreserve")}</button>
                  : <button type="button" className="q-btn ghost xs" disabled={busy} aria-label={T("settings.plan.cart.reserveAria", { app: p.code })} onClick={() => toggle(p.code, false)}>{T("settings.plan.cart.reserve")}</button>)}
                {!using && <button type="button" className="q-btn ghost xs" aria-label={T("settings.plan.cart.removeAria", { app: p.code })} onClick={() => out(p.code)}>{T("settings.plan.cart.remove")}</button>}
              </li>
            ))}
          </ul>
        )}
        {more.length > 0 && rows.length < 5 && (
          <div className="q-dr-add"><span className="cap">{T("settings.plan.cart.more")}</span>
            <div>{more.map((p) => <button key={p.code} type="button" aria-label={T("settings.plan.cart.addAria", { app: p.code })} onClick={() => put(p.code)}><Icon name="plus" /><PackName app={p.code as PackApp} bare /><span className="q-num">{T("settings.plan.won", { n: n(p.price_won) })}</span></button>)}</div>
          </div>
        )}
        {(over || near) && (
          <div className="q-dr-biz" role="status">
            <div>
              <b>{T(c.gap < 0 ? "settings.plan.cart.bizLess" : c.gap === 0 ? "settings.plan.cart.bizSame" : "settings.plan.cart.bizNear", { n: n(Math.abs(c.gap)) })}</b>
              <p>{T("settings.plan.cart.bizBody")}{diff > 0 ? ` ${T("settings.plan.cart.bizMore", { n: locale === "en" ? n(diff * 10000) : diff })}` : diff < 0 ? ` ${T("settings.plan.cart.bizFewer", { n: locale === "en" ? n(-diff * 10000) : -diff })}` : ""}{on.length ? ` ${T("settings.plan.cart.bizSwitch")}` : ""}</p>
            </div>
            <Link className={`q-btn${over ? "" : " outline"}`} href={`/console/${ws}/settings/plan#plans`}>{T("settings.plan.cart.bizStart")}</Link>
          </div>
        )}
        {some && (
          <PaySum rows={[[T("settings.plan.cart.credits"), man(c.credits)], [T("settings.plan.cart.supply"), T("settings.plan.won", { n: n(c.sum) })], [T("settings.plan.cart.vat"), T("settings.plan.won", { n: n(c.vat) })],
            ...(c.split ? [[T("settings.plan.cart.fromNext", { date: md(c.next) }), T("settings.plan.won", { n: n(c.total) })] as [string, string]] : [[T("settings.plan.cart.next"), date(c.next)] as [string, string]])]}
            total={c.adding ? [T("settings.plan.cart.today"), T("settings.plan.won", { n: n(c.todayAmount) }), T("settings.plan.cart.todaySub", { date: md(c.lastDay), n: c.leftDays })] : [T(c.split ? "settings.plan.cart.today" : "settings.plan.cart.total"), T("settings.plan.won", { n: n(c.todayAmount) })]} />
        )}
        {some && (
          <div className="q-dr-acts">
            {pay.open && !pay.isOwner && <div className="q-note" role="status">{T("settings.plan.cart.ownerReq")}</div>}
            {pay.open && pay.isOwner && <>
              <button type="button" className={`q-btn${over ? " outline" : ""}`} onClick={onPay}>{over ? T("settings.plan.cart.payOver") : picks.length > 1 ? T("settings.plan.cart.payMany", { n: picks.length }) : T("settings.plan.cart.payOne")}</button>
              <p className="q-pd-tip">{c.adding ? T("settings.plan.cart.ruleAdd", { month: nextMonth, date: md(c.next) }) : T("settings.plan.cart.ruleFresh")}</p>
            </>}
            {!pay.open && <>
              <button type="button" className={`q-btn${over ? " outline" : ""}`} onClick={ask}>{T("settings.plan.cart.ask")}</button>
              <p className="q-pd-tip">{T("settings.plan.cart.askNote")}</p>
            </>}
          </div>
        )}
      </section>
    </>
  );
}

// 결제 확인 팝업(PayDialog 재사용). 카드가 없으면 이름과 휴대전화를 받아 카드 등록 결제창으로 보내고, 있으면 곧바로 결제한다. 금액은 서버가 다시 계산하며 expected 와 다르면 청구하지 않는다.
function PackPay({ locale, ws, packs, on, picks, c, pay, T, n, onClose, onDone }: { locale: Locale; ws: string; packs: AppPack[]; on: string[]; picks: string[]; c: Cart; pay: PackPayInfo; T: Tr; n: (v: number) => string; onClose: () => void; onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(""), [phone, setPhone] = useState(""), [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [paying, setPaying] = useState(false), [note, setNote] = useState("");
  const fail = (e: string) => setErr(T(KNOWN.includes(e) ? (["not_available", "unknown", "no_card"].includes(e) ? `settings.plan.cart.err.${e}` : `settings.plan.biz.err.${e}`) : "settings.plan.biz.err.other"));
  useEffect(() => {
    if (!paying) return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [paying, router]);
  // 결제한 팩이 모두 켜지면 안내를 닫고 담은 팩을 비운다. 부모가 이 팝업을 내리므로 새로고침 interval 도 멈춘다.
  useEffect(() => { if (paying && !payingNext(picks, on)) onDone(); }, [paying, picks, on, onDone]);
  const go = async () => {
    setErr("");
    if (!agree) return setErr(T("settings.plan.biz.err.consent_required"));
    setBusy(true);
    try {
      const s = await startPackSignupAction(ws, name, phone, agree, picks, c.expected);
      if (!s.ok) { fail(s.error); setBusy(false); return; }
      if (s.payurl) { sessionStorage.setItem(PACK_KEY, JSON.stringify({ ws, packs: picks, expected: c.expected, consentId: s.consentId, at: Date.now() })); window.location.href = s.payurl; return; }
      const r = await chargePacksAction(ws, picks, c.expected, s.consentId);
      if (!r.ok) { fail(r.error); setBusy(false); return; }
      if (r.status === "activated") setNote(T("settings.plan.cart.activated"));
      setPaying(true); router.refresh();
    } catch { fail("other"); setBusy(false); }
  };
  if (paying) return <div className="q-note" role="status"><b>{T("settings.plan.cart.paying")}</b> {note || T("settings.plan.cart.payingBody")}</div>;
  const list = packs.filter((p) => picks.includes(p.code));
  // 오늘 금액과 VAT 는 언제나 expected(서버가 청구하는 금액) 기준이다. 매달 결제액이 다르면 "다음 결제일부터" 줄로 따로 보인다.
  const vat = c.todayAmount - c.supplyToday;
  const tip = !pay.hasCard ? "settings.plan.cart.payTip" : c.adding ? "settings.plan.cart.payTipCardAdd" : "settings.plan.cart.payTipCard";
  return (
    <PayDialog locale={locale} title={T(c.adding ? "settings.plan.cart.payAddTitle" : "settings.plan.cart.payTitle")} busy={busy} err={err} onClose={onClose}
      acts={<>
        <button type="button" className="q-btn outline" disabled={busy} onClick={onClose}>{T("settings.plan.cancel")}</button>
        <button type="button" className="q-btn" disabled={busy || !agree || (!pay.hasCard && (!name.trim() || !phone.trim()))} onClick={go}>{T(busy ? "settings.plan.cart.going" : pay.hasCard ? "settings.plan.cart.goPay" : "settings.plan.cart.goCard")}</button>
      </>}>
      <PaySum rows={[...list.map((p) => [`${p.code} Business`, T("settings.plan.won", { n: n(p.price_won) })] as [string, string]), [T("settings.plan.cart.vat"), T("settings.plan.won", { n: n(vat) })],
        c.split ? [T("settings.plan.cart.fromNext", { date: fmtMd(locale, c.next) }), T("settings.plan.won", { n: n(c.total) })] : [T("settings.plan.cart.next"), fmtDate(locale, c.next)]]}
        total={[T(c.split ? "settings.plan.cart.today" : "settings.plan.cart.total"), T("settings.plan.won", { n: n(c.todayAmount) })]} />
      <p className="q-pd-tip">{T(tip)}</p>
      {!pay.hasCard && <>
        <PayField label={T("settings.plan.biz.name")} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        <PayField label={T("settings.plan.phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" value={phone} onChange={(e) => setPhone(e.target.value)}
          hint={<>{T("settings.plan.phoneHint")} <Link className="q-link" href="/privacy" target="_blank">{T("settings.plan.privacy")}</Link></>} />
      </>}
      <p className="q-pd-tip">{T("settings.plan.cart.refund")}</p>
      <PayCheck checked={agree} onChange={setAgree}>{T("settings.plan.cart.payConsent")} <Link className="q-link" href="/terms" target="_blank">{T("settings.plan.terms")}</Link></PayCheck>
    </PayDialog>
  );
}
