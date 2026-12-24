"use client";

import { useState } from "react";
import { quiry } from "@/components/embed/quiry";
import { t, type Locale } from "@/lib/i18n";
import { PACKS } from "@/lib/credit-pricing";

// 충전 묶음은 src/lib/credit-pricing.ts 표에서 읽는다. 결제는 플래그(payEnabled)가 꺼져 있으면 비활성이 아니라 도입 문의 안내로 이어진다.
const perTenK = (won: number, credits: number) => Math.round((won / credits) * 10000);
export default function ChargePanel({ locale, payEnabled }: { locale: Locale; payEnabled: boolean }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const n = (v: number) => v.toLocaleString("ko-KR");
  const [pick, setPick] = useState(0);
  const [closed, setClosed] = useState(false);
  const pay = () => {
    // ponytail: 결제(PayApp)가 붙으면 payEnabled 분기에서 결제창을 연다. 지금은 켜지 않는다.
    if (!payEnabled) setClosed(true);
  };
  return (
    <>
      <div className="q-tiers" role="radiogroup" aria-label={T("settings.plan.chargeAria")}>
        {PACKS.map((p, i) => (
          <label key={p.code} className="q-tier">
            <input type="radio" name="pk" checked={pick === i} onChange={() => setPick(i)} />
            <span className="tn"><b>{T(`settings.plan.${p.code}`)}{p.off > 0 && <em className="off">{T("settings.plan.off", { n: p.off })}</em>}</b><small>{T(`settings.plan.${p.code}s`)}</small></span>
            <span className="tp q-num">{p.list && <s>{T("settings.plan.won", { n: n(p.list) })}</s>}<b>{T("settings.plan.won", { n: n(p.supply) })}</b><small>{T("settings.plan.perTenK", { n: n(perTenK(p.supply, p.credits)) })}</small></span>
          </label>
        ))}
      </div>
      <div className="q-swrow ac">
        <span className="ac-ava" aria-hidden="true"><img src="/avatars/otter.webp" alt="" /></span>
        <div className="t"><b>{T("settings.plan.auto")}</b><span>{T("settings.plan.autoBody")}</span></div>
        <label className="q-sw"><input type="checkbox" disabled={!payEnabled} /><span className="q-sw-t" /><span className="sr-only">{T("settings.plan.autoAria")}</span></label>
      </div>
      <div className="q-payrow"><p className="q-muted">{T("settings.plan.refundNote")}</p><button type="button" className="q-btn" onClick={pay}>{T("settings.plan.pay")}</button></div>
      {closed && (
        <div className="q-note" role="status">
          {T("settings.plan.payClosed")}{" "}
          <button type="button" className="q-link" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot: "settings-plan-charge" })}>{T("settings.plan.payInquire")}</button>
        </div>
      )}
    </>
  );
}
