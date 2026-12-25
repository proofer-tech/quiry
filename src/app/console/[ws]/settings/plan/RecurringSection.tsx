"use client";

import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import { BUSINESS_BILLED_WON } from "@/lib/plan-table";
import PayDialog, { PaySum } from "./PayDialog";
import { cancelBusiness, undoCancelBusiness, removePacksAction, undoRemovePacksAction } from "./card-actions";
import type { BillView } from "./BillingPanel";
import { useBill, vat } from "./bill-ui";

// 정기 결제 구역(시안 SettingsPlanBilling). Business+ 한 줄(금액, 다음 결제일, 해지하기), 해지 예정(해지 취소), 결제 실패 안내,
// 개별팩은 팩마다 한 줄(빼기, 빼기 취소)과 다음 결제 합계. 단추는 소유자에게만 그리고, 서버 액션이 소유자를 한 번 더 확인한다.
export function hasRecurring(v: BillView) { return v.plan === "business" || !!v.pack?.items.length; }
export default function RecurringSection({ locale, ws, v }: { locale: Locale; ws: string; v: BillView }) {
  const { T, n, won, date, day, busy, err, setErr, run } = useBill(locale);
  const [ask, setAsk] = useState<string | null>(null); // "cancel" 또는 뺄 팩 코드
  if (!hasRecurring(v)) return null;
  const own = v.isOwner;
  const pk = v.pack ?? null;
  const keep = pk?.items.filter((i) => !i.removeAt) ?? [];
  const nowWon = vat(keep.reduce((a, i) => a + i.price, 0));
  const grace = v.plan === "business" && v.state === "past_due" && v.graceUntil ? v.graceUntil : null;
  const failedAt = grace ? v.nextAt ?? new Date(Date.parse(grace) - 7 * 86400_000).toISOString() : null; // 실패해도 next_payment_at 은 그대로다
  const packGrace = !grace && pk?.graceUntil ? pk.graceUntil : null; // 개별팩 매달 결제 실패 유예. 실패해도 pack_renews_at 은 그대로라 그날은 남은 결제분이다
  const close = () => { setAsk(null); setErr(""); };
  const btn = (label: string, on: () => void) => own && <div className="actions"><button type="button" className="q-btn outline xs" disabled={busy} onClick={on}>{label}</button></div>;
  const row = (title: string, sub: string, act?: React.ReactNode, key?: string) => (
    <div className="q-imp-row" key={key}><div><b>{title}</b><small className="q-num">{sub}</small></div>{act}</div>
  );
  const asked = pk?.items.find((i) => i.pack === ask) ?? null;
  return (
    <section className="q-bs">
      <h2>{T("settings.plan.mg.rec.title")}</h2>
      {grace && failedAt && (
        <div className="q-note warn" role="alert"><div><b>{T("settings.plan.mg.rec.failTitle", { date: day(failedAt) })}</b>{T("settings.plan.mg.rec.failBody", { date: day(grace) })}</div></div>
      )}
      {packGrace && (
        <div className="q-note warn" role="alert"><div><b>{T("settings.plan.mg.rec.packFailTitle")}</b>{T(v.card ? "settings.plan.mg.rec.packFailBody" : "settings.plan.mg.rec.packFailNoCard", { date: day(packGrace) })}</div></div>
      )}
      <div className="q-imp">
        {v.plan === "business" && (v.cancelAt
          ? row(T("settings.plan.mg.rec.cancelTitle"), T("settings.plan.mg.rec.cancelBody", { date: date(v.cancelAt) }), btn(T("settings.plan.mg.undo"), () => run(() => undoCancelBusiness(ws))))
          : row(T("settings.plan.mg.rec.biz", { won: won(BUSINESS_BILLED_WON) }),
            grace && failedAt ? T("settings.plan.mg.rec.due", { date: day(failedAt) }) : v.nextAt ? T("settings.plan.mg.rec.bizNext", { date: date(v.nextAt) }) : T("settings.plan.mg.rec.vatIn"),
            btn(T("settings.plan.mg.rec.cancel"), () => setAsk("cancel"))))}
        {pk?.items.map((i) => i.removeAt
          ? row(T("settings.plan.mg.rec.packRemoving", { app: i.pack }), T("settings.plan.mg.rec.packRemovingBody", { date: date(i.removeAt) }), btn(T("settings.plan.mg.rec.packUndo"), () => run(() => undoRemovePacksAction(ws, [i.pack]))), i.pack)
          : row(T("settings.plan.mg.rec.pack", { app: i.pack, won: won(i.price) }), T("settings.plan.mg.rec.packSub", { n: locale === "en" ? n(i.credits) : n(i.credits / 10000) }), btn(T("settings.plan.mg.rec.packRemove"), () => setAsk(i.pack)), i.pack))}
        {pk && keep.length > 0 && pk.nextAt && row(T("settings.plan.mg.rec.packNext", { won: won(nowWon) }), packGrace ? T("settings.plan.mg.rec.due", { date: day(pk.nextAt) }) : T("settings.plan.mg.rec.packNextBody", { date: date(pk.nextAt) }))}
      </div>
      {!ask && err && <p role="alert" className="q-pd-err">{err}</p>}
      {own && ask === "cancel" && (
        <PayDialog locale={locale} title={T("settings.plan.mg.rec.cancelAsk")} busy={busy} err={err} onClose={close}
          acts={<>
            <button type="button" className="q-btn outline" disabled={busy} onClick={close}>{T("settings.plan.mg.rec.keep")}</button>
            <button type="button" className="q-btn danger-fill" disabled={busy} onClick={() => run(() => cancelBusiness(ws))}>{T("settings.plan.mg.rec.cancel")}</button>
          </>}>
          <p className="q-pd-tip">{T("settings.plan.mg.rec.cancelConfirm", { date: v.nextAt ? date(v.nextAt) : "-" })}</p>
        </PayDialog>
      )}
      {own && asked && (
        <PayDialog locale={locale} title={T("settings.plan.mg.rec.packAsk", { app: asked.pack })} busy={busy} err={err} onClose={close}
          acts={<>
            <button type="button" className="q-btn outline" disabled={busy} onClick={close}>{T("settings.plan.mg.rec.keep")}</button>
            <button type="button" className="q-btn danger-fill" disabled={busy} onClick={() => run(() => removePacksAction(ws, [asked.pack]))}>{T("settings.plan.mg.rec.packRemove")}</button>
          </>}>
          <p className="q-pd-tip">{T("settings.plan.mg.rec.packConfirm", { date: pk?.nextAt ? date(pk.nextAt) : "-" })}</p>
          <PaySum rows={[[T("settings.plan.mg.rec.sumNow"), won(nowWon)]]} total={[T("settings.plan.mg.rec.sumAfter"), won(vat(keep.reduce((a, i) => a + (i.pack === asked.pack ? 0 : i.price), 0))), T("settings.plan.mg.rec.vatInShort")]} />
        </PayDialog>
      )}
    </section>
  );
}
