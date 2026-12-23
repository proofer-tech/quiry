"use client";

import { quiry } from "@/components/embed/quiry";
import Link from "next/link";
import Icon from "@/components/console/Icon";
import PackName, { type PackApp } from "@/components/PackName";
import { t, type Locale } from "@/lib/i18n";

// Free, Business, Partner 비교 카드. 결제 화면이 없어 Business 와 Partner 의 시작 버튼은 위젯으로 도입 문의를 연다.
export default function PlanCards({ locale, plan, ws }: { locale: Locale; plan: string; ws: string }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const ask = (spot: string) => (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot });
  const li = (k: string, hit?: boolean, sub?: string) => <li key={k} className={hit ? "hit" : undefined}><Icon name="check" /><span>{T(`settings.plan.${k}`)}{sub && <small>{T(`settings.plan.${sub}`)}</small>}</span></li>;
  const allLi = (
    <li key="all"><Icon name="check" /><span className="q-tipline">{T("settings.plan.all")}<span className="q-plantip"><button type="button" className="q-plantip-b" aria-label={T("settings.plan.allAria")} aria-haspopup="true">?</button><span className="q-plantip-pop"><span className="q-plantip-in"><small>{T("settings.plan.p4")}</small>{(["chat", "send", "form", "term", "link"] as PackApp[]).map((k) => { const d = T(`settings.plan.pack.${k}`); return <Link key={k} href={`/console/${ws}/settings/plan/single#pack-${k}`} aria-label={`${k} Business: ${d}`}><PackName app={k} bare /><small aria-hidden="true">{d}</small></Link>; })}</span></span></span></span></li>
  );
  const is = (p: string) => plan === p;
  const cur = <button type="button" className="q-btn outline" disabled>{T("settings.plan.current")}</button>;
  return (
    <div className="q-plans three">
      <article className={`q-pl${is("free") ? " on" : ""}`}>
        <div className="q-pl-t"><h3>Free</h3>{is("free") && <span className="q-chip">{T("settings.plan.using")}</span>}</div>
        <div className="q-pl-p"><b className="q-num">{T("settings.plan.won", { n: "0" })}</b></div>
        <p className="q-pl-for">{T("settings.plan.freeFor")}</p>
        <ul>{li("f1", false, "f1s")}{li("f2")}{li("f3")}{li("f4")}</ul>
        {is("free") ? cur : !is("partner") && <button type="button" className="q-btn outline" disabled>Free</button>}
      </article>
      <article className={`q-pl${is("business") ? " on" : is("free") ? " rec" : ""}`}>
        <div className="q-pl-t"><h3>Business+</h3>{is("business") && <span className="q-chip">{T("settings.plan.using")}</span>}</div>
        <div className="q-pl-p"><b className="q-num">{T("settings.plan.bizPrice")}</b><span>{T("settings.plan.bizPriceSub")}</span></div>
        <p className="q-pl-for">{T("settings.plan.bizFor")}</p>
        <ul>{li("b1", true, "b1s")}{["b2", "b3", "b8"].map((k) => li(k))}{allLi}</ul>
        {is("business") ? cur : is("free") && <button type="button" className="q-btn" onClick={() => ask("settings-plan-business")}>{T("settings.plan.bizStart")}</button>}
        {!is("partner") && <Link className="q-link q-pl-single" href={`/console/${ws}/settings/plan/single`}>{T("settings.plan.singleLink")}</Link>}
      </article>
      <article className={`q-pl${is("partner") ? " on" : ""}`}>
        <div className="q-pl-t"><h3>Partner</h3><span className="q-chip brand">{T(is("partner") ? "settings.plan.using" : "settings.plan.inquiry")}</span></div>
        <div className="q-pl-p"><b>{T("settings.plan.negotiated")}</b><span>{T("settings.plan.negotiatedSub")}</span></div>
        <p className="q-pl-for">{T("settings.plan.partnerFor")}</p>
        <ul>{["pa1", "pa2", "pa3", "pa4"].map((k) => li(k))}</ul>
        {is("partner") ? cur : <button type="button" className="q-btn outline" onClick={() => ask("settings-plan")}>{T("settings.plan.inquire")}</button>}
      </article>
    </div>
  );
}
