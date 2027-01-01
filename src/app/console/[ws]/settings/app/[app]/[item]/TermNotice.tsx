"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import { planPath } from "@/lib/base-url";
import type { Switch, TermPatch, TermSettings } from "@/lib/term-settings";
import type { TermFromSite } from "@/lib/term-save";
import { MAIL_ADDR } from "@/lib/mail-addr";
import { saveTermSettings } from "./actions";

// 약관과 동의 설정(시안 TermItems 아래쪽): 자동 통지와 재확인 스위치, quiry 표시. Free 에서는 잠기고 서버도 막는다.
// 발송이 꺼진 채 자동 통지나 재확인을 켜면 서버가 needs_send 를 돌려주고, 여기서 발송도 함께 켤지 묻는다.
export default function TermNotice({ ws, locale, term, partner, manage, sites }: { ws: string; locale: Locale; term: TermSettings; partner: boolean; manage: boolean; sites: TermFromSite[] }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `settings.app.term.${k}`, v);
  const router = useRouter();
  const dlg = useRef<HTMLDialogElement>(null);
  const [ask, setAsk] = useState<TermPatch | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (patch: TermPatch, withSend = false) => {
    setBusy(true); setErr("");
    const r = await saveTermSettings(ws, patch, withSend).catch(() => ({ ok: false, code: undefined as undefined }));
    setBusy(false);
    if (r.code === "needs_send") { setAsk(patch); dlg.current?.showModal(); return; }
    dlg.current?.close();
    if (!r.ok) return setErr(r.code === "partner_only" ? T("errPartner") : T("err"));
    router.refresh();
  };
  const when = (s: Switch) => (s.at ? new Date(s.at).toLocaleString(locale === "ko" ? "ko-KR" : "en-US") : "");
  const row = (key: "autoNotice" | "reconfirm", name: string, desc: string, label: string, s: Switch) => (
    <div className="q-frow top">
      <span className="lbl">{name}</span>
      <span className="q-field">
        <span>{desc}</span>
        <label className="q-sw">
          <input type="checkbox" role="switch" checked={s.on} disabled={!manage || !partner || busy} aria-label={label} onChange={(e) => void run({ [key]: e.target.checked })} />
          <span className="q-sw-t" aria-hidden="true" />
          <span className="q-sw-l">{partner ? label : T("lock")}</span>
        </label>
        {s.at && <span className="q-muted">{when(s)}</span>}
      </span>
    </div>
  );
  return (
    <div>
      <header className="q-head"><div><h1>{T("notice")}</h1></div></header>
      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <h2>{T("title")} <span className="q-muted">{T("partner")}</span></h2>
        <p className="q-muted">{T("desc")}</p>
        {row("autoNotice", T("autoName"), T("autoDesc"), T("autoSwitch"), term.autoNotice)}
        {row("reconfirm", T("reName"), T("reDesc"), T("reSwitch"), term.reconfirm)}
        {!partner && <div className="q-note"><b>{T("freeTitle")}</b><p>{T("freeBody")}</p><a className="q-btn" href={planPath(ws, "term")}>{T("upgrade")}</a></div>}
      </section>
      <section className="q-sec">
        <h2>{T("fromTitle")}</h2>
        <p className="q-muted">{T("fromDesc")}</p>
        {!sites.length && <p className="q-muted">{T("fromEmpty")}</p>}
        {sites.map((s) => (
          <div key={s.id} className="q-frow top" role="radiogroup" aria-label={T("fromAria", { site: s.name })}>
            <span className="lbl">{s.name}</span>
            <span className="q-field">
              {[false, true].map((v) => (
                <label key={String(v)} className="q-check">
                  <input type="radio" name={`term-from-${s.id}`} checked={s.term === v} disabled={!manage || busy} onChange={() => void run({ from: { widgetId: s.id, term: v } })} />{" "}
                  {v ? MAIL_ADDR.term : s.ownAddress ? T("fromOwn", { address: s.ownAddress }) : T("fromOwnNone")}
                </label>
              ))}
              {s.noSender
                ? <span className="q-muted">{T("fromNoSender", { address: MAIL_ADDR.term })} <Link href={`/console/${ws}/settings/app/send/sender`} className="q-link">{T("fromAddSender")}</Link></span>
                : <span className="q-muted">{!s.address ? T("fromBlocked") : T(!s.ownAddress ? "fromNoDomain" : "fromNow", { address: s.address })}</span>}
            </span>
          </div>
        ))}
      </section>
      <section className="q-sec">
        <h2>{T("brandTitle")} <span className="q-muted">{T("partner")}</span></h2>
        <div className="q-frow top">
          <span className="lbl">{T("brandName")}</span>
          <span className="q-field">
            <span>{T(partner ? "brandDescPartner" : "brandDesc")}</span>
            <label className="q-sw">
              <input type="checkbox" role="switch" checked={term.showQuiry} disabled={!manage || !partner || busy} aria-label={T("brandSwitch")} onChange={(e) => void run({ showQuiry: e.target.checked })} />
              <span className="q-sw-t" aria-hidden="true" />
              <span className="q-sw-l">{partner ? T("brandSwitch") : T("lock")}</span>
            </label>
          </span>
        </div>
      </section>
      {err && <p className="q-flash err" role="alert">{err}</p>}
      <dialog ref={dlg} className="q-integ-dlg" aria-labelledby="term-needs" onClose={() => setAsk(null)}>
        <div className="mh"><h2 id="term-needs">{T("needsTitle")}</h2></div>
        <div className="mb"><p>{T("needsBody")}</p></div>
        <div className="mf">
          <button type="button" className="q-btn outline" onClick={() => dlg.current?.close()}>{T("needsNo")}</button>
          <button type="button" className="q-btn" disabled={busy || !ask} onClick={() => ask && void run(ask, true)}>{T("needsYes")}</button>
        </div>
      </dialog>
    </div>
  );
}
