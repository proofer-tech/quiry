"use client";

import { useState } from "react";
import { t, type Locale } from "@/lib/i18n";
import PayDialog, { PayField } from "./PayDialog";
import { startCardRegistration, cancelBusiness, undoCancelBusiness, deleteBillingCard, removePacksAction, undoRemovePacksAction } from "./card-actions";

// Business+ 결제 관리. 카드(카드사와 가린 번호만), 다음 결제일, 결제 내역, 해지 예약과 취소, 카드 바꾸기와 삭제, 유예 안내.
// 소유자가 아니면 보기만 한다. 버튼은 소유자에게만 그리고, 서버 액션이 소유자를 한 번 더 확인한다.
export type BillView = {
  isOwner: boolean; plan: string; state: string | null; nextAt: string | null; graceUntil: string | null; cancelAt: string | null;
  card: { name: string | null; mask: string | null } | null;
  payments: { kind: string; amount: number; status: string; at: string }[];
  // 개별팩: 쓰는 팩과 빼기 예약일, 다음 결제일, 매달 결제액(VAT 포함), 팩 결제 내역
  pack?: { items: { pack: string; removeAt: string | null }[]; nextAt: string | null; monthly: number; payments: { amount: number; status: string; mode: string | null; items: { pack: string; price: number }[]; at: string }[] } | null;
};
const KNOWN = ["flag_off", "not_available", "db_error", "forbidden", "invalid_buyer", "no_card", "not_business", "no_cancel_scheduled"];
export default function BillingPanel({ locale, ws, v }: { locale: Locale; ws: string; v: BillView }) {
  const T = (k: string, p?: Record<string, string | number>) => t(locale, k, p);
  const n = (x: number) => x.toLocaleString(locale === "en" ? "en-US" : "ko-KR");
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale === "en" ? "en-US" : "ko-KR", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Seoul" });
  const [ask, setAsk] = useState<"" | "cancel" | "delete" | "card">("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const biz = v.plan === "business";
  const next = v.nextAt ? date(v.nextAt) : "";
  const pk = v.pack ?? null;
  const pkRemoving = pk?.items.filter((i) => i.removeAt).map((i) => i.pack) ?? [];
  const pkKeep = pk?.items.filter((i) => !i.removeAt).map((i) => i.pack) ?? [];
  const pkName = (c: string) => T(`settings.plan.single.${c}.app`);
  const grace = v.state === "past_due" && v.graceUntil;

  const run = async (f: () => Promise<{ ok: boolean; error?: string }>) => {
    setErr(""); setBusy(true);
    try {
      const r = await f();
      if (r.ok) { window.location.reload(); return; } // ponytail: 서버 컴포넌트 값이 바뀌므로 통째로 다시 연다
      setErr(T(`settings.plan.mg.err.${KNOWN.includes(r.error ?? "") ? r.error : "other"}`));
    } catch { setErr(T("settings.plan.mg.err.other")); }
    setBusy(false);
  };
  const reg = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await startCardRegistration(ws, name, phone);
      if (r.ok) { sessionStorage.removeItem("quiry.pack.start"); window.location.href = r.payurl; return; }
      setErr(T(`settings.plan.mg.err.${KNOWN.includes(r.error) ? r.error : "other"}`));
    } catch { setErr(T("settings.plan.mg.err.other")); }
    setBusy(false);
  };
  const close = () => { setAsk(""); setErr(""); };
  const box = { display: "flex", flexDirection: "column", gap: 12 } as const;
  const row = { display: "flex", gap: 8, flexWrap: "wrap" } as const;
  const status = (s: string) => T(`settings.plan.mg.pay.${["paid", "failed", "requested", "unknown", "refunded", "cancelled"].includes(s) ? s : "unknown"}`);
  return (
    <div id="billing" style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 24 }}>
      <div className="q-sech"><h2>{T("settings.plan.mg.title")} {(biz || !pk) && <span className="q-chip" style={{ marginLeft: 6 }}>Business+</span>}</h2></div>
      {grace && (
        <div className="q-note warn" role="alert">
          <b>{T("settings.plan.mg.graceTitle", { date: date(v.graceUntil as string) })}</b> {T("settings.plan.mg.graceBody", { date: date(v.graceUntil as string) })}
        </div>
      )}
      {v.cancelAt && (
        <div className="q-note" role="status" style={box}>
          <span><b>{T("settings.plan.mg.cancelOn", { date: date(v.cancelAt) })}</b> {T("settings.plan.mg.cancelBody", { date: date(v.cancelAt) })}</span>
          {v.isOwner && <div style={row}><button type="button" className="q-btn outline" disabled={busy} onClick={() => run(() => undoCancelBusiness(ws))}>{T("settings.plan.mg.undo")}</button></div>}
        </div>
      )}
      {pk && (
        <div className="q-note" role="status" style={box}>
          <b>{T("settings.plan.mg.pack.title")}</b>
          <span>{pk.items.map((i) => pkName(i.pack)).join(", ")}</span>
          {pk.nextAt && <span>{T("settings.plan.mg.next")}: <b className="q-num">{date(pk.nextAt)}</b></span>}
          <span>{T("settings.plan.mg.pack.monthly")}: <b className="q-num">{T("settings.plan.won", { n: n(pk.monthly) })}</b></span>
          {pkRemoving.length > 0 && pk.nextAt && <span>{T("settings.plan.mg.pack.removing", { names: pkRemoving.map(pkName).join(", "), date: date(pk.nextAt) })}</span>}
          {v.isOwner && (
            <div style={row}>
              {pkKeep.length > 0 && <button type="button" className="q-btn outline" disabled={busy} onClick={() => run(() => removePacksAction(ws, pkKeep))}>{T("settings.plan.mg.pack.remove")}</button>}
              {pkRemoving.length > 0 && <button type="button" className="q-btn outline" disabled={busy} onClick={() => run(() => undoRemovePacksAction(ws, pkRemoving))}>{T("settings.plan.mg.pack.undo")}</button>}
            </div>
          )}
        </div>
      )}
      <div className="q-swrow mid">
        <div className="t">
          <b>{T("settings.plan.mg.card")}</b>
          <span>{v.card ? `${v.card.name ?? ""} ${v.card.mask ?? ""}`.trim() || T("settings.plan.mg.cardSet") : T("settings.plan.mg.noCard")}</span>
        </div>
      </div>
      {biz && !v.cancelAt && next && <div className="q-swrow mid"><div className="t"><b>{T("settings.plan.mg.next")}</b><span className="q-num">{next}</span></div></div>}
      {v.isOwner ? (
        <div style={row}>
          <button type="button" className="q-btn outline" disabled={busy} onClick={() => setAsk("card")}>{T(v.card ? "settings.plan.mg.change" : "settings.plan.mg.register")}</button>
          {v.card && <button type="button" className="q-btn outline" disabled={busy} onClick={() => setAsk("delete")}>{T("settings.plan.mg.delete")}</button>}
          {biz && !v.cancelAt && <button type="button" className="q-btn outline" disabled={busy} onClick={() => setAsk("cancel")}>{T("settings.plan.mg.cancel")}</button>}
        </div>
      ) : <p className="q-muted">{T("settings.plan.mg.viewOnly")}</p>}
      {v.isOwner && ask === "cancel" && (
        <PayDialog locale={locale} title={T("settings.plan.mg.cancelAsk")} busy={busy} err={err} onClose={close}
          acts={<>
            <button type="button" className="q-btn outline" disabled={busy} onClick={close}>{T("settings.plan.cancel")}</button>
            <button type="button" className="q-btn" disabled={busy} onClick={() => run(() => cancelBusiness(ws))}>{T("settings.plan.mg.cancelGo")}</button>
          </>}>
          <p className="q-pd-tip">{T("settings.plan.mg.cancelConfirm", { date: next || "-" })}</p>
        </PayDialog>
      )}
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
      {!ask && err && <p role="alert" style={{ color: "var(--danger, #c0392b)", margin: 0 }}>{err}</p>}
      <div style={box}>
        <b>{T("settings.plan.mg.history")}</b>
        {v.payments.length ? (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {v.payments.map((p, i) => (
              <li key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span>{date(p.at)} · {T(`settings.plan.mg.kind.${p.kind === "subscription" ? "subscription" : "pack"}`)}</span>
                <b className="q-num">{T("settings.plan.won", { n: n(p.amount) })} <small>{status(p.status)}</small></b>
              </li>
            ))}
          </ul>
        ) : !pk?.payments.length && <p className="q-muted">{T("settings.plan.mg.noHistory")}</p>}
        {pk && pk.payments.length > 0 && (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {pk.payments.map((p, i) => (
              <li key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span>{date(p.at)} · {T("settings.plan.mg.kind.appPack")}: {p.items.map((x) => `${pkName(x.pack)} ${T("settings.plan.won", { n: n(x.price) })}`).join(", ")}</span>
                <b className="q-num">{T("settings.plan.won", { n: n(p.amount) })} <small>{status(p.status)}</small></b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
