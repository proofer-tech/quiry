"use client";

import { useEffect, useState } from "react";
import BusinessStart from "./BusinessStart";
import { takeBizResume } from "@/lib/biz-resume";
import { BIZ_OPEN } from "./UpgradeNote";
import { quiry } from "@/components/embed/quiry";
import Link from "next/link";
import Icon from "@/components/console/Icon";
import PackName, { type PackApp } from "@/components/PackName";
import { t, type Locale } from "@/lib/i18n";

// Free, Business, Partner 비교 카드. 결제 화면이 없어 Business 와 Partner 의 시작 버튼은 위젯으로 도입 문의를 연다.
// bizPay: 결제 시작이 닫혀 있으면 off(도입 문의 그대로), 소유자는 owner, 다른 멤버는 member. cardReady 는 카드 등록과 동의가 끝나 첫 결제만 남은 상태다.
export type BizPay = { mode: "off" | "owner" | "member"; cardReady: boolean; card?: { name: string | null; mask: string | null } | null };
export default function PlanCards({ locale, plan, ws, bizPay = { mode: "off", cardReady: false }, usingPacks = false }: { locale: Locale; plan: string; ws: string; bizPay?: BizPay; usingPacks?: boolean }) {
  const [openBiz, setOpenBiz] = useState(false);
  const [resume, setResume] = useState(false);
  // 카드 등록 결제창으로 나가기 전에 남긴 표시(BusinessStart). 표시가 있을 때만 돌아온 것으로 보고 첫 결제를 시작한다. 예전에 등록한 카드가 남아 있다고 화면을 열 때마다 결제하지 않는다.
  useEffect(() => {
    if (takeBizResume(sessionStorage, bizPay.cardReady)) { setResume(true); setOpenBiz(true); }
  }, [bizPay.cardReady]);
  // plan 이 free 를 벗어나면(결제 성공) 자동 결제 표시를 접는다. router.refresh 로 free 에 다시 와도 첫 결제를 또 부르지 않는다.
  useEffect(() => { if (plan !== "free") { setResume(false); setOpenBiz(false); } }, [plan]);
  // 사용량 아래 업그레이드 안내(UpgradeNote)의 시작 단추가 같은 팝업을 열도록 알린다
  useEffect(() => {
    const on = () => setOpenBiz(true);
    window.addEventListener(BIZ_OPEN, on);
    return () => window.removeEventListener(BIZ_OPEN, on);
  }, []);
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const ask = (spot: string) => (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot });
  const li = (k: string, hit?: boolean, sub?: string) => <li key={k} className={hit ? "hit" : undefined}><Icon name="check" /><span>{T(`settings.plan.${k}`)}{sub && <small>{T(`settings.plan.${sub}`)}</small>}</span></li>;
  const allLi = (
    <li key="all"><Icon name="check" /><span className="q-tipline">{T("settings.plan.all")}<span className="q-plantip"><button type="button" className="q-plantip-b" aria-label={T("settings.plan.allAria")} aria-haspopup="true">?</button><span className="q-plantip-pop"><span className="q-plantip-in">{(["chat", "send", "form", "term", "link"] as PackApp[]).map((k) => { const d = T(`settings.plan.pack.${k}`); return <Link key={k} href={`/console/${ws}/settings/plan/single#pack-${k}`} aria-label={`${k} Business: ${d}`}><PackName app={k} bare /><small aria-hidden="true">{d}</small></Link>; })}</span></span></span></span></li>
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
        {is("free") ? cur : is("business") ? <p className="q-muted" style={{ marginTop: "auto" }}>{T("settings.plan.downNote")}</p> : !is("partner") && <button type="button" className="q-btn outline" disabled>Free</button>}
      </article>
      <article className={`q-pl${is("business") ? " on" : is("free") ? " rec" : ""}`}>
        <div className="q-pl-t"><h3>Business+</h3>{is("business") && <span className="q-chip">{T("settings.plan.using")}</span>}</div>
        <div className="q-pl-p"><b className="q-num">{T("settings.plan.bizPrice")}</b><span>{T("settings.plan.bizPriceSub")}</span></div>
        <p className="q-pl-for">{T("settings.plan.bizFor")}</p>
        <ul>{li("b1", true, "b1s")}{["b2", "b3", "b8"].map((k) => li(k))}{allLi}</ul>
        {is("business") ? cur : is("free") && (bizPay.mode === "off"
          ? <button type="button" className="q-btn" onClick={() => ask("settings-plan-business")}>{T("settings.plan.bizStart")}</button>
          : bizPay.mode === "owner"
            ? (!openBiz && <button type="button" className="q-btn" onClick={() => setOpenBiz(true)}>{T("settings.plan.bizStart")}</button>)
            : <div className="q-note" role="status">{T("settings.plan.biz.ownerReq")}</div>)}
        {is("free") && bizPay.mode === "owner" && openBiz && <BusinessStart locale={locale} ws={ws} resume={resume} card={bizPay.card ?? null} usingPacks={usingPacks} onClose={() => setOpenBiz(false)} />}
        {is("free") && <Link className="q-link q-pl-single" href={`/console/${ws}/settings/plan/single`}>{T("settings.plan.singleLink")}</Link>}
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
