"use client";

import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import PayDialog, { PayField } from "./PayDialog";
import { startCardRegistration, deleteBillingCard } from "./card-actions";
import type { BillView } from "./BillingPanel";
import { useBill } from "./bill-ui";

// 결제 카드 구역. 카드사와 가린 번호, 카드 등록과 바꾸기, 삭제. 소유자가 아니면 보기만 하고 안내 문장을 보인다.
export default function CardSection({ locale, ws, v }: { locale: Locale; ws: string; v: BillView }) {
  const { T, busy, setBusy, err, setErr, fail, run } = useBill(locale);
  const [ask, setAsk] = useState<"" | "delete" | "card">("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const biz = v.plan === "business";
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
          </div>
          {v.isOwner && (
            <div className="actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="q-btn outline xs" disabled={busy} onClick={() => setAsk("card")}>{T(v.card ? "settings.plan.mg.change" : "settings.plan.mg.register")}</button>
              {v.card && <button type="button" className="q-btn outline xs" disabled={busy} onClick={() => setAsk("delete")}>{T("settings.plan.mg.delete")}</button>}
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
          <p className="q-pd-tip">{T(biz ? "settings.plan.mg.deleteBiz" : "settings.plan.mg.deleteFree")}</p>
        </PayDialog>
      )}
      {v.isOwner && ask === "card" && (
        <PayDialog locale={locale} title={T(v.card ? "settings.plan.mg.change" : "settings.plan.mg.register")} busy={busy} err={err} onClose={close}
          acts={<>
            <button type="button" className="q-btn outline" disabled={busy} onClick={close}>{T("settings.plan.cancel")}</button>
            <button type="button" className="q-btn" disabled={busy || !name.trim() || !phone.trim()} onClick={reg}>{T(busy ? "settings.plan.biz.going" : "settings.plan.biz.go")}</button>
          </>}>
          <p className="q-pd-tip">{T(v.card ? "settings.plan.mg.changeBody" : "settings.plan.mg.registerBody")}</p>
          <PayField label={T("settings.plan.biz.name")} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          <PayField label={T("settings.plan.phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </PayDialog>
      )}
    </section>
  );
}
