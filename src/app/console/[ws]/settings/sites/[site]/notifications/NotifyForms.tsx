"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";

type Contact = { channels: string[]; delaySec: number; minIntervalSec: number; activeWindowSec: number };

// 사이트 > 알림의 저장 폼 둘: 시간 기본값과 고객 발송 방법, 알림 메일. 둘 다 site-notify op 로 저장한다.
function useSave(ws: string, siteId: string) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const save = async (body: Record<string, unknown>) => {
    setState("saving");
    try {
      const r = await fetch(`/api/console/${ws}/site-notify`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ site_id: siteId, ...body }) });
      if (!r.ok) throw new Error(String(r.status));
      setState("saved"); router.refresh();
    } catch { setState("error"); }
  };
  return { state, save, reset: () => setState("idle") };
}
const Status = ({ state, L }: { state: string; L: Locale }) => (
  <>
    {state === "saved" && <span className="q-muted" role="status">{t(L, "common.saved")}</span>}
    {state === "error" && <span className="q-muted" role="alert" style={{ color: "var(--q-danger)" }}>{t(L, "settings.site.notify.saveFailed")}</span>}
  </>
);

export function TimingForm({ ws, siteId, contact, debounceSec, manage, locale: L }: { ws: string; siteId: string; contact: Contact; debounceSec: number; manage: boolean; locale: Locale }) {
  const { state, save, reset } = useSave(ws, siteId);
  const [c, setC] = useState(contact);
  const [d, setD] = useState(debounceSec);
  const num = (key: keyof Omit<Contact, "channels">, min: number) => (
    <span className="q-frow-ctl"><input className="q-input q-num" type="number" value={c[key]} min={min} disabled={!manage} style={{ width: 120, textAlign: "right" }}
      onChange={(e) => { setC({ ...c, [key]: Number(e.target.value) }); reset(); }} /><span className="q-muted">{t(L, "settings.notifications.seconds")}</span></span>
  );
  return (
    <form className="q-sec" style={{ borderTop: 0, paddingTop: 0 }} onSubmit={(e) => { e.preventDefault(); if (manage) void save({ notify_contact: c, notify_operator: { debounceSec: d } }); }}>
      <h2>{t(L, "settings.notifications.defaults")}</h2>
      <div className="q-grid2">
        <label className="q-frow"><span className="lbl">{t(L, "settings.notifications.delaySec")}</span>{num("delaySec", 0)}</label>
        <label className="q-frow"><span className="lbl">{t(L, "settings.notifications.minIntervalSec")}</span>{num("minIntervalSec", 0)}</label>
        <label className="q-frow"><span className="lbl">{t(L, "settings.notifications.activeWindowSec")}</span>{num("activeWindowSec", 15)}</label>
        <label className="q-frow"><span className="lbl">{t(L, "settings.notifications.debounceSec")}</span>
          <span className="q-frow-ctl"><input className="q-input q-num" type="number" value={d} min={0} disabled={!manage} style={{ width: 120, textAlign: "right" }}
            onChange={(e) => { setD(Number(e.target.value)); reset(); }} /><span className="q-muted">{t(L, "settings.notifications.seconds")}</span></span>
        </label>
      </div>
      <div className="q-frow wide"><span className="lbl">{t(L, "settings.notifications.contactChannels")}</span>
        <div className="q-frow-ctl" role="group" aria-label={t(L, "settings.notifications.contactChannels")}>
          <label className="q-check"><input type="checkbox" checked={c.channels.includes("email")} disabled={!manage}
            onChange={(e) => { setC({ ...c, channels: e.target.checked ? ["email"] : [] }); reset(); }} /> {t(L, "settings.notifications.kind.email")}</label>
          <label className="q-check"><input type="checkbox" disabled /> {t(L, "settings.notifications.kind.sms")}</label>
          <span className="q-chip memo">{t(L, "settings.notifications.comingSoon")}</span>
        </div>
      </div>
      {manage && <div className="q-actions"><button className="q-btn" disabled={state === "saving"}>{t(L, "common.save")}</button><Status state={state} L={L} /></div>}
    </form>
  );
}

export function MailForm({ ws, siteId, fromName, replyTo, manage, locale: L }: { ws: string; siteId: string; fromName: string; replyTo: string; manage: boolean; locale: Locale }) {
  const { state, save, reset } = useSave(ws, siteId);
  const [v, setV] = useState({ fromName, replyTo });
  return (
    <form className="q-sec" onSubmit={(e) => { e.preventDefault(); if (manage) void save({ mail_from_name: v.fromName, mail_reply_to: v.replyTo }); }}>
      <h2>{t(L, "settings.site.notify.mailTitle")}</h2>
      <label className="q-frow"><span className="lbl">{t(L, "settings.site.notify.fromName")}</span>
        <input className="q-input" value={v.fromName} maxLength={40} disabled={!manage} style={{ maxWidth: 400 }} onChange={(e) => { setV({ ...v, fromName: e.target.value }); reset(); }} /></label>
      <label className="q-frow"><span className="lbl">{t(L, "settings.site.notify.replyTo")}</span>
        <input className="q-input" type="email" value={v.replyTo} disabled={!manage} style={{ maxWidth: 400 }} onChange={(e) => { setV({ ...v, replyTo: e.target.value }); reset(); }} /></label>
      {manage && <div className="q-actions"><button className="q-btn" disabled={state === "saving"}>{t(L, "common.save")}</button><Status state={state} L={L} /></div>}
    </form>
  );
}
