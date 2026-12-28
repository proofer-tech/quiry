"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePushSubscribe } from "@/hooks/usePushSubscribe";
import { t, type Locale } from "@/lib/i18n";
import Icon from "./Icon";

type Props = { locale: Locale; ws: string; vapidPublicKey: string | null; siteName: string | null; widgetSeen: boolean; addSiteHref: string; installHref: string; testHref: string | null; inviteHref: string; importRow?: ReactNode };

// 문의가 한 번도 없는 워크스페이스의 오른쪽 칸: 단계 완료는 실제 상태(사이트 있음, 위젯 첫 로드, 이 기기 알림 구독)로 판단한다.
// 첫 문의가 들어오면 서버가 이 칸 대신 오늘 현황을 그린다
export default function InboxStart({ locale, ws, vapidPublicKey, siteName, widgetSeen, addSiteHref, installHref, testHref, inviteHref, importRow }: Props) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `console.inboxEmpty.${k}`, v);
  const push = usePushSubscribe(ws, vapidPublicKey, locale);
  const hasSite = !!siteName;
  // 테스트 문의는 첫 문의가 들어오면 이 화면이 사라지므로 이 화면에서는 늘 남은 단계다
  const steps = [
    { done: hasSite, title: T("stepSite"), sub: siteName ?? T("stepSiteSub"), act: hasSite ? null : <Link className="q-btn outline" href={addSiteHref}>{T("stepSite")}</Link> },
    { done: widgetSeen, title: T("stepWidget"), sub: T("stepWidgetSub"), act: widgetSeen ? null : <Link className="q-btn outline" href={hasSite ? installHref : addSiteHref}>{T("stepWidgetBtn")}</Link> },
    { done: false, title: T("stepTest"), sub: T("stepTestSub"), act: testHref ? <a className="q-btn outline" href={testHref} target="_blank" rel="noreferrer">{T("stepTestBtn")}</a> : <Link className="q-btn outline" href={addSiteHref}>{T("stepSite")}</Link> },
    { done: push.state === "on", title: T("stepPush"), sub: T("stepPushSub"), act: push.state === "off" || push.state === "busy" ? <button type="button" className="q-btn outline" disabled={push.state === "busy"} onClick={push.subscribe}>{T("stepPushBtn")}</button> : null },
  ];
  // 이 기기에서 알림을 받을 수 없는 경우(브라우저 미지원, 차단)는 남은 단계로 세지 않는다
  const left = steps.filter((s, i) => !s.done && !(i === 3 && (push.state === "unsupported" || push.state === "denied" || push.state === "checking"))).length;
  return (
    <div className="td">
      <div className="td-h"><h2>{T("startTitle")}</h2><span>{T("startLeft", { n: left })}</span></div>
      <p className="td-lead">{T("startLead")}</p>
      <ol className="td-steps">
        {steps.map((s, i) => (
          <li key={i} className={s.done ? "done" : undefined}>
            <span className="td-n">{s.done ? <Icon name="check" /> : i + 1}</span>
            <span><b>{s.title}</b><small>{s.sub}</small></span>
            {s.done ? <span className="td-ok">{T("stepDone")}</span> : s.act}
          </li>
        ))}
      </ol>
      <div className="td-sec">
        <h3>{T("team")}</h3>
        <Link className="td-row" href={inviteHref}>
          <span className="av plus" aria-hidden="true"><Icon name="plus" /></span>
          <span><b>{T("invite")}</b><small>{T("inviteSub")}</small></span>
          <Icon name="chevronRight" />
        </Link>
      </div>
      {importRow}
    </div>
  );
}
