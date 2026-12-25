"use client";

import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import PayDialog, { PayField } from "./PayDialog";
import { startCardRegistration, deleteBillingCard } from "./card-actions";
import type { BillView } from "./BillingPanel";
import { useBill } from "./bill-ui";

// 결제 카드 구역. 카드사와 가린 번호, 쓰임 한 줄, 카드 등록과 삭제(바꾸기는 없다). 소유자가 아니면 보기만 하고 안내 문장을 보인다.
export default function CardSection({ locale, ws, v }: { locale: Locale; ws: string; v: BillView }) {
  const { T, date, day, busy, setBusy, err, setErr, fail, run } = useBill(locale);
  const [ask, setAsk] = useState<"" | "delete" | "card">("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const biz = v.plan === "business";
  const packs = !!v.pack?.items.length;
  if (!v.card && !biz && !packs) return null; // Free 이고 카드와 개별팩이 모두 없으면 구역이 없다
  const nextAt = biz ? v.nextAt : v.pack?.nextAt ?? null;
  const use = biz ? (v.cancelAt ? T("settings.plan.mg.card.useCancel", { day: day(v.cancelAt) }) : T("settings.plan.mg.card.useBiz")) : packs ? T("settings.plan.mg.card.usePack") : T("settings.plan.mg.card.useFree");
  // 결제 실패 유예 중에는 next_payment_at 이 이미 지난 실패일이라, 기한을 유예 끝 날짜로 적는다(정기 결제 구역 안내와 같은 날짜)
  const grace = biz ? (v.state === "past_due" ? v.graceUntil : null) : v.pack?.graceUntil ?? null;
  const sub = v.card ? use : grace ? T("settings.plan.mg.noCardGrace", { date: day(grace) }) : nextAt ? T("settings.plan.mg.noCardBy", { date: date(nextAt) }) : "";
  const delBody = biz && !v.cancelAt && nextAt ? T("settings.plan.mg.deleteBiz", { date: date(nextAt) }) : !biz && packs && nextAt ? T("settings.plan.mg.deletePack", { date: date(nextAt) }) : T("settings.plan.mg.deleteFree");
  const reg = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await startCardRegistration(ws, name, phone);
      if (r.ok) { sessionStorage.removeItem("quiry.pack.start"); window.location.href = r.payurl; return; }
      fail(r.error);
    } catch { fail(); }
    setBusy(false);
  };
  const close = () => { setAsk(""); setErr(""); };
  return (
    <section className="q-bs">
      <h2>{T("settings.plan.mg.card")}</h2>
      <div className="q-imp">
        <div className="q-imp-row">
          <div>
            <b>{v.card ? `${v.card.name ?? ""} ${v.card.mask ?? ""}`.trim() || T("settings.plan.mg.cardSet") : T("settings.plan.mg.noCard")}</b>
            {sub && <small className="q-num">{sub}</small>}
          </div>
          {v.isOwner && (
            <div className="actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {v.card
                ? <button type="button" className="q-btn outline xs" disabled={busy} onClick={() => setAsk("delete")}>{T("settings.plan.mg.delete")}</button>
                : <button type="button" className="q-btn xs" disabled={busy} onClick={() => setAsk("card")}>{T("settings.plan.mg.register")}</button>}
            </div>
          )}
        </div>
      </div>
      {!v.isOwner && <p className="q-muted">{T("settings.plan.mg.viewOnly")}</p>}
      {!ask && err && <p role="alert" className="q-pd-err">{err}</p>}
      {v.isOwner && ask === "delete" && (
        <PayDialog locale={locale} title={T("settings.plan.mg.deleteAsk")} busy={busy} err={err} onClose={close}
          acts={<>
            <button type="button" className="q-btn outline" disabled={busy} onClick={close}>{T("settings.plan.cancel")}</button>
            <button type="button" className="q-btn" disabled={busy} onClick={() => run(() => deleteBillingCard(ws))}>{T("settings.plan.mg.deleteGo")}</button>
          </>}>
          <p className="q-pd-tip">{delBody}</p>
        </PayDialog>
      )}
      {v.isOwner && ask === "card" && (
        <PayDialog locale={locale} title={T("settings.plan.mg.register")} busy={busy} err={err} onClose={close}
          acts={<>
            <button type="button" className="q-btn outline" disabled={busy} onClick={close}>{T("settings.plan.cancel")}</button>
            <button type="button" className="q-btn" disabled={busy || !name.trim() || !phone.trim()} onClick={reg}>{T(busy ? "settings.plan.biz.going" : "settings.plan.biz.go")}</button>
          </>}>
          <p className="q-pd-tip">{T("settings.plan.mg.registerBody")}</p>
          <PayField label={T("settings.plan.mg.regName")} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          <PayField label={T("settings.plan.mg.regPhone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </PayDialog>
      )}
    </section>
  );
}
