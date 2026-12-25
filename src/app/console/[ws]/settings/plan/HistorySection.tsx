"use client";

import type { Locale } from "@/lib/i18n";
import type { BillView } from "./BillingPanel";
import { useBill } from "./bill-ui";

// 결제 내역 구역. Business+ 요금, 크레딧 충전, 개별팩 요금을 날짜순(최근 것 먼저) 표 하나로 보인다.
export default function HistorySection({ locale, v }: { locale: Locale; v: BillView }) {
  const { T, won } = useBill(locale);
  const status = (s: string) => ["paid", "failed", "requested", "unknown", "refunded", "cancelled"].includes(s) ? s : "unknown";
  const pkName = (c: string) => T(`settings.plan.single.${c}.app`);
  type Row = { at: string; what: string; sub?: string; amount: number; status: string };
  const rows: Row[] = [
    ...v.payments.map((p) => ({ at: p.at, what: T(`settings.plan.mg.kind.${p.kind === "subscription" ? "subscription" : "pack"}`), amount: p.amount, status: status(p.status) })),
    ...(v.pack?.payments ?? []).map((p) => ({ at: p.at, what: T("settings.plan.mg.kind.appPack"), sub: p.items.map((x) => pkName(x.pack)).join(", "), amount: p.amount, status: status(p.status) })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)); // ponytail: 소수 건이라 전부 합쳐 정렬한다. 건수가 늘면 서버에서 합친다
  return (
    <section className="q-bs">
      <h2>{T("settings.plan.mg.history")}</h2>
      {rows.length ? (
        <div className="q-table-wrap">
          <table className="q-table">
            <thead><tr><th>{T("settings.plan.mg.col.date")}</th><th>{T("settings.plan.mg.col.what")}</th><th className="is-num">{T("settings.plan.mg.col.amount")}</th><th className="is-num">{T("settings.plan.mg.col.status")}</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="q-num" style={{ whiteSpace: "nowrap" }}>{new Date(r.at).toLocaleDateString(locale === "en" ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul" })}</td>
                  <td>{r.what}{r.sub && <> <small className="q-muted">{r.sub}</small></>}</td>
                  <td className="is-num">{r.status === "cancelled" || r.status === "refunded" ? <span className="q-was">{won(r.amount)}</span> : won(r.amount)}</td>
                  <td className="is-num"><span className={`q-chip${r.status === "paid" ? " success" : r.status === "failed" ? " danger" : ""}`}>{T(`settings.plan.mg.pay.${r.status}`)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="q-muted">{T("settings.plan.mg.noHistory")}</p>}
    </section>
  );
}
