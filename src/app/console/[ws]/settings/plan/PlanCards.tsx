"use client";

import { quiry } from "@/components/embed/quiry";
import Icon from "@/components/console/Icon";
import { t, type Locale } from "@/lib/i18n";

// Free, Business 비교 카드와 결제 주기 토글. Business 시작하기는 결제 화면이 없으므로 위젯으로 문의를 연다
export default function PlanCards({ locale, plan }: { locale: Locale; plan: string }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const won = (n: number) => T("settings.plan.won", { n: n.toLocaleString(locale === "en" ? "en-US" : "ko-KR") });
  const partner = plan === "partner";
  const free = ["f1", "f2", "f3", "f4"], pro = ["p1", "p2", "p3", "p4", "p5", "p6"];
  const li = (k: string, hit?: boolean) => <li key={k} className={hit ? "hit" : undefined}><Icon name="check" />{T(`settings.plan.${k}`)}</li>;
  return (
    <>
      <div className="q-sech"><h2>{T("settings.plan.pick")}</h2></div>
      <div className="q-plans">
        <article className={`q-pl${partner ? "" : " on"}`}>
          <div className="q-pl-t"><h3>Free</h3>{!partner && <span className="q-chip">{T("settings.plan.using")}</span>}</div>
          <div className="q-pl-p"><b className="q-num">{won(0)}</b></div>
          <p className="q-pl-for">{T("settings.plan.freeFor")}</p>
          <ul>{free.map((k) => li(k))}</ul>
          <button type="button" className="q-btn outline" disabled>{partner ? "Free" : T("settings.plan.current")}</button>
        </article>
        <article className={`q-pl${partner ? " on" : ""}`}>
          <div className="q-pl-t"><h3>Business</h3><span className="q-chip brand">{T(partner ? "settings.plan.using" : "settings.plan.inquiry")}</span></div>
          <div className="q-pl-p"><b>{T("settings.plan.negotiated")}</b><span>{T("settings.plan.negotiatedSub")}</span></div>
          <p className="q-pl-for">{T("settings.plan.partnerFor")}</p>
          <ul>{pro.map((k) => li(k, k === "p2"))}</ul>
          {partner
            ? <button type="button" className="q-btn outline" disabled>{T("settings.plan.current")}</button>
            : <button type="button" className="q-btn" onClick={() => (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot: "settings-plan" })}>{T("settings.plan.inquire")}</button>}
        </article>
      </div>
    </>
  );
}
