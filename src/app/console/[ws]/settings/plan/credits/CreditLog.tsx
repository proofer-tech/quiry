"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import CreditCost from "@/components/CreditCost";
import "@/components/credit-cost.css";
import Icon from "@/components/console/Icon";
import { t, type Locale } from "@/lib/i18n";
import type { LogRow } from "@/lib/credits-data";
import { loadCreditLog } from "./actions";

const METER_KEYS = ["conversation", "form_response", "send_mail", "link_click", "consent", "sms", "pack"];
const RATES: [string, number | null][] = [["conversation", 90], ["form_response", 30], ["send_mail", 10], ["link_click", 1], ["consent", 1], ["api", null], ["sms", 900], ["lms", 2250], ["alimtalk", 650]];
const pad = (v: number) => String(v).padStart(2, "0");
const kstText = (iso: string) => { const d = new Date(Date.parse(iso) + 9 * 3600_000); return `${pad(d.getUTCMonth() + 1)}. ${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };

export default function CreditLog({ ws, locale, ym, meter, months, monthly, balance, initial, openRate }: {
  ws: string; locale: Locale; ym: string; meter: string | null; months: string[]; monthly: number | null; balance: number; initial: { rows: LogRow[]; next: number | null }; openRate: boolean;
}) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const n = (v: number) => v.toLocaleString("ko-KR");
  const router = useRouter();
  const [rows, setRows] = useState(initial.rows);
  const [next, setNext] = useState(initial.next);
  const [busy, startLoad] = useTransition();
  const [, nav] = useTransition();
  const sentinel = useRef<HTMLDivElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  // 거르는 값이 바뀌면 서버가 새로 읽은 첫 쪽으로 바꾼다
  useEffect(() => { setRows(initial.rows); setNext(initial.next); }, [initial]);
  useEffect(() => { if (openRate) dlg.current?.showModal(); }, [openRate]);
  const more = useCallback(() => {
    if (next === null || busy) return;
    startLoad(async () => {
      const r = await loadCreditLog(ws, ym, meter, next);
      if (!r) { setNext(null); return; }
      setRows((cur) => [...cur, ...r.rows]);
      setNext(r.next);
    });
  }, [next, busy, ws, ym, meter]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || next === null) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, next]);
  const go = (m: string, k: string | null) => nav(() => router.replace(`/console/${ws}/settings/plan/credits?m=${m}${k ? `&k=${k}` : ""}`));
  const body = (r: LogRow) => {
    const what = r.meter ? T(`credit.meter.${r.meter}`) : "";
    if (r.reason === "grant") return T("credit.log.bodyGrant");
    if (r.reason === "expire") return T("credit.log.bodyExpire");
    if (r.reason === "refund") return T("credit.log.bodyRefund");
    if (r.meter === "send_mail") return r.text ? T("credit.log.bodyMail", { subject: r.text, n: r.n }) : T("credit.log.bodyMailNoTitle", { n: r.n });
    if (r.meter === "conversation") return r.n > 1 ? T("credit.log.bodyOne", { what, n: r.n }) : T("credit.log.bodyConv");
    if (r.meter === "link_click" || r.meter === "consent") return r.n > 1 ? T("credit.log.bodyHour", { what, n: r.n }) : T("credit.log.bodyOne", { what, n: 1 });
    return T("credit.log.bodyOne", { what, n: r.n });
  };
  const csv = () => {
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines = [[T("credit.log.colAt"), T("credit.log.colWhat"), T("credit.log.colBody"), T("credit.log.colCredit"), T("credit.log.colLeft")].map(q).join(",")];
    for (const r of rows) lines.push([q(kstText(r.at)), q(r.meter ? T(`credit.meter.${r.meter}`) : ""), q(body(r)), String(r.delta), String(r.bal)].join(","));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `credits-${ym}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const mm = ym.slice(5);
  return (
    <div className="q-sec first">
      <div className="q-sech">
        <h2>{T("credit.log.section")} <span className="q-chip" style={{ marginLeft: 6 }}>{T("credit.log.monthChip", { m: Number(mm) })}</span></h2>
        <select className="q-input sm" aria-label={T("credit.log.pickMonth")} value={ym} onChange={(e) => go(e.target.value, meter)}>
          {months.map((m) => <option key={m} value={m}>{T("credit.log.monthLabel", { y: m.slice(0, 4), m: Number(m.slice(5)) })}</option>)}
        </select>
      </div>
      <div className="q-logbar">
        <select className="q-input sm" aria-label={T("credit.log.pickMeter")} value={meter ?? "all"} onChange={(e) => go(ym, e.target.value === "all" ? null : e.target.value)}>
          <option value="all">{T("credit.log.all")}</option>
          {METER_KEYS.map((k) => <option key={k} value={k}>{T(`credit.meter.${k}`)}</option>)}
        </select>
        <span className="q-muted q-num">{T("credit.log.left", { n: monthly === null ? n(balance) : `${n(balance)} / ${n(monthly)}` })}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="q-btn outline sm-h" onClick={() => dlg.current?.showModal()}>{T("credit.rate.open")}</button>
        <button type="button" className="q-btn outline sm-h" onClick={csv} disabled={!rows.length}>{T("credit.log.csv")}</button>
      </div>
      <dialog ref={dlg} className="q-dialog q-ratepanel" aria-label={T("credit.rate.title")} id="rate" onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        <div className="q-rp-h"><div><b>{T("credit.rate.title")}</b><span className="q-muted">{T("credit.rate.sub")}</span></div><button type="button" className="q-icon-btn" aria-label={T("credit.rate.close")} onClick={() => dlg.current?.close()}><Icon name="x" /></button></div>
        <div className="q-table-wrap"><table className="q-table">
          <thead><tr><th>{T("credit.rate.colWhat")}</th><th>{T("credit.rate.colWhen")}</th><th className="is-num">{T("credit.rate.colCost")}</th></tr></thead>
          <tbody>{RATES.map(([k, rate]) => <tr key={k}><td>{T(`credit.meter.${k}`)}</td><td className="q-muted">{T(`credit.when.${k}`)}</td><td className="is-num"><CreditCost n={rate ?? 0} size="md" locale={locale === "en" ? "en" : "ko"} /></td></tr>)}</tbody>
        </table></div>
        <p className="q-muted">{T("credit.rate.note")}</p>
        <div className="q-rp-f"><button type="button" className="q-btn sm-h" onClick={() => dlg.current?.close()}>{T("credit.rate.ok")}</button></div>
      </dialog>
      <div className="q-table-wrap"><table className="q-table">
        <thead><tr><th style={{ width: 120 }}>{T("credit.log.colAt")}</th><th style={{ width: 110 }}>{T("credit.log.colWhat")}</th><th>{T("credit.log.colBody")}</th><th className="is-num" style={{ width: 110 }}>{T("credit.log.colCredit")}</th><th className="is-num" style={{ width: 110 }}>{T("credit.log.colLeft")}</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="q-num q-muted">{kstText(r.at)}</td>
              <td>{r.meter ? T(`credit.meter.${r.meter}`) : T(r.reason === "expire" ? "credit.log.bodyExpire" : "credit.meter.pack")}</td>
              <td>{body(r)}</td>
              <td className="is-num"><CreditCost n={r.delta} size="md" locale={locale === "en" ? "en" : "ko"} /></td>
              <td className="is-num q-num">{monthly === null && r.bal === 0 ? "-" : n(r.bal)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={5} className="q-muted" style={{ textAlign: "center", padding: "28px 16px" }}>{T("credit.log.empty")}</td></tr>}
        </tbody>
      </table></div>
      <div ref={sentinel} className="q-logmore">{next !== null ? <><span className="q-spin" aria-hidden="true" /><span className="q-muted">{T("credit.log.more")}</span></> : rows.length ? <span className="q-muted">{T("credit.log.end")}</span> : null}</div>
      <span className="sr-only" aria-live="polite">{busy ? T("credit.log.loading") : ""}</span>
    </div>
  );
}
