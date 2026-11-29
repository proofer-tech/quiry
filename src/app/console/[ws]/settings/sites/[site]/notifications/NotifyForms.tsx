"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSaveState, type SaveState } from "@/hooks/useSaveState";
import { SaveStatus } from "@/components/console/SaveStatus";
import { t, type Locale } from "@/lib/i18n";

type Contact = { channels: string[]; delaySec: number; minIntervalSec: number; activeWindowSec: number };

// 사이트 > 알림의 저장 폼 둘: 시간 기본값과 고객 발송 방법, 알림 메일. 둘 다 site-notify op 로 저장한다.
// action 이 있으면(워크스페이스 알림 화면) 그 서버 액션으로 저장한다
export type WsSave = (body: Record<string, unknown>) => Promise<boolean>;
function useSave(ws: string, siteId: string, action?: WsSave) {
  const { state, save, reset } = useSaveState(ws, "site-notify");
  const router = useRouter();
  const [st, setSt] = useState<SaveState>("idle");
  if (action) return {
    state: st, reset: () => setSt("idle"),
    save: async (body: Record<string, unknown>) => { setSt("saving"); const ok = await action(body).catch(() => false); setSt(ok ? "saved" : "error"); if (ok) router.refresh(); },
  };
  return { state, save: (body: Record<string, unknown>) => save({ site_id: siteId, ...body }), reset };
}
const Status = ({ state, L }: { state: SaveState; L: Locale }) => <SaveStatus state={state} failKey="settings.site.notify.saveFailed" locale={L} />;

export function TimingForm({ ws, siteId, contact, debounceSec, manage, locale: L, action }: { ws: string; siteId: string; contact: Contact; debounceSec: number; manage: boolean; locale: Locale; action?: WsSave }) {
  const { state, save, reset } = useSave(ws, siteId, action);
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

export function MailForm({ ws, siteId, fromName, replyTo, manage, locale: L, action }: { ws: string; siteId: string; fromName: string; replyTo: string; manage: boolean; locale: Locale; action?: WsSave }) {
  const { state, save, reset } = useSave(ws, siteId, action);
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
