"use client";

import type { Locale } from "@/lib/i18n";
import type { BillView } from "./BillingPanel";
import { useBill } from "./bill-ui";

// 결제 내역 구역. Business+ 와 충전 결제, 개별팩 결제를 최근 것부터 보인다.
export default function HistorySection({ locale, v }: { locale: Locale; v: BillView }) {
  const { T, won, date } = useBill(locale);
  const pk = v.pack ?? null;
  const status = (s: string) => T(`settings.plan.mg.pay.${["paid", "failed", "requested", "unknown", "refunded", "cancelled"].includes(s) ? s : "unknown"}`);
  const pkName = (c: string) => T(`settings.plan.single.${c}.app`);
  const ul = { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } as const;
  const li = { display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" } as const;
  return (
    <section className="q-bs">
      <h2>{T("settings.plan.mg.history")}</h2>
      {v.payments.length ? (
        <ul style={ul}>
          {v.payments.map((p, i) => (
            <li key={i} style={li}>
              <span>{date(p.at)} · {T(`settings.plan.mg.kind.${p.kind === "subscription" ? "subscription" : "pack"}`)}</span>
              <b className="q-num">{won(p.amount)} <small>{status(p.status)}</small></b>
            </li>
          ))}
        </ul>
      ) : !pk?.payments.length && <p className="q-muted">{T("settings.plan.mg.noHistory")}</p>}
      {pk && pk.payments.length > 0 && (
        <ul style={ul}>
          {pk.payments.map((p, i) => (
            <li key={i} style={li}>
              <span>{date(p.at)} · {T("settings.plan.mg.kind.appPack")}: {p.items.map((x) => `${pkName(x.pack)} ${won(x.price)}`).join(", ")}</span>
              <b className="q-num">{won(p.amount)} <small>{status(p.status)}</small></b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
