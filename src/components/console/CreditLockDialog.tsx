"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { t, type Locale } from "@/lib/i18n";
import { planPath } from "@/lib/base-url";
import CreditCost from "@/components/CreditCost";
import Icon from "./Icon";

// 크레딧이 모자라 잠긴 문의를 열려 할 때 뜨는 안내(시안 ConsoleInboxCreditLocked). 서버가 주소의 lock=credit 으로 띄우고 닫으면 closeHref 로 돌아간다.
// 결제는 플래그 뒤라 버튼은 요금제 화면(충전 묶음, 도입 문의)으로 잇는다. 단가는 서버가 credit_rates 에서 읽어 rates 로 넘긴다.
export default function CreditLockDialog({ locale, ws, n, rates, closeHref }: { locale: Locale; ws: string; n: number; rates: Record<string, number>; closeHref: string }) {
  const router = useRouter();
  const close = () => router.replace(closeHref, { scroll: false });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  const l = locale === "en" ? "en" : "ko";
  return (
    <>
      <div className="q-scrim" aria-hidden="true" onClick={close} />
      <section className="q-dialog q-up" role="dialog" aria-modal="true" aria-labelledby="up-title">
        <span className="q-dialog-grab" aria-hidden="true" />
        <header className="q-dialog-head"><h2 id="up-title">{t(locale, "credit.lock.title")}</h2><button type="button" className="q-icon-btn" aria-label={t(locale, "limit.close")} onClick={close}><Icon name="x" /></button></header>
        <p className="q-muted" style={{ margin: 0 }}>{t(locale, "credit.lock.body", { n })}</p>
        <ul className="q-up-list">
          <li><Icon name="check" /><span>{t(locale, "credit.lock.l1a")}<CreditCost n={rates.conversation} locale={l} />{t(locale, "credit.lock.l1b")}<CreditCost n={rates.form_response} locale={l} />{t(locale, "credit.lock.l1c")}<CreditCost n={rates.consent} locale={l} />{t(locale, "credit.lock.l1d")}</span></li>
          <li><Icon name="check" />{t(locale, "credit.lock.l2")}</li>
          <li><Icon name="check" />{t(locale, "credit.lock.l3")}</li>
        </ul>
        <div className="q-up-acts">
          <a className="q-btn block" href={planPath(ws, "inbox-locked")}>{t(locale, "settings.app.term.upgrade")}</a>
          <button type="button" className="q-up-later" onClick={close}>{t(locale, "limit.later")}</button>
        </div>
        <p className="q-up-note">{t(locale, "credit.lock.note")}</p>
      </section>
    </>
  );
}
