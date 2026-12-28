"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Icon from "@/components/console/Icon";
import { consoleApi } from "@/components/console/api";
import { t, type Locale } from "@/lib/i18n";

export type Settings = {
  done_message: string; popup_close_seconds: number | null; verify_contact: boolean; one_per_person: boolean; allow_draft: boolean;
  notify_mode: string; notify_config: { enabled?: boolean; customer_email?: boolean; customer_sms?: boolean };
};
export type Header = { source: "workspace" | "site" | "form"; name: string; icon: string | null };
type Preview = { wsName: string; wsLogo: string | null; siteName: string; siteIcon: string | null; siteKey: string | null };
const HEADER_ERRORS = ["header_source_invalid", "header_name_invalid", "header_name_required", "header_name_too_long", "header_icon_type", "header_icon_size", "header_icon_square", "header_icon_upload"];
const ICON_OK = ["image/png", "image/jpeg", "image/svg+xml"];
type Key = "customer_email" | "customer_sms" | "enabled";
const CLOSE = [3, 5, 10, null] as const;

export default function FormSettings({ ws, locale, formId, title, isOpen, manage, isDefault, initial, site, responses, header, headerPreview }: {
  ws: string; locale: Locale; formId: string; title: string; isOpen: boolean; manage: boolean; isDefault: boolean; initial: Settings; site: { email: boolean; sms: boolean; name: string }; responses?: number | null; header: Header; headerPreview: Preview;
}) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const router = useRouter();
  const [s, setS] = useState<Settings>(initial);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error" | "default">("idle");
  const patch = (p: Partial<Settings>) => { setS({ ...s, ...p }); setDirty(true); setState("idle"); };
  // 위쪽 표시: icon 은 지금 아이콘 주소(또는 방금 고른 파일의 미리 보기), file 이 있으면 저장할 때 올리고 iconCleared 면 지운다
  const [h, setH] = useState<Header>(header);
  const [file, setFile] = useState<File | null>(null);
  const [hErr, setHErr] = useState<{ field: "name" | "icon"; msg: string } | null>(null);
  const pickHeader = (p: Partial<Header>) => { setH({ ...h, ...p }); setDirty(true); setState("idle"); setHErr(null); };
  const pickIcon = (f: File | undefined) => {
    if (!f) return;
    if (!ICON_OK.includes(f.type)) return setHErr({ field: "icon", msg: t(locale, "form.header.error.header_icon_type") });
    if (f.size > 1024 * 1024) return setHErr({ field: "icon", msg: t(locale, "form.header.error.header_icon_size") });
    setFile(f); pickHeader({ icon: URL.createObjectURL(f) });
  };
  const custom = s.notify_mode === "custom";
  const nc = s.notify_config;
  // '이 설문만 따로'로 처음 바꾸면 지금 사이트 값에서 시작한다
  const cur: Record<Key, boolean> = { customer_email: custom ? nc.customer_email === true : site.email, customer_sms: custom ? nc.customer_sms === true : site.sms, enabled: custom ? nc.enabled !== false : true };
  const setNotify = (mode: string) => patch({ notify_mode: mode, notify_config: mode === "custom" ? { ...cur } : nc });
  const setRow = (k: Key, v: boolean) => patch({ notify_config: { ...cur, [k]: v } });

  const call = (op: string, extra: Record<string, unknown>) => consoleApi(ws, op, { form_id: formId, ...extra });
  const save = async () => {
    if (isDefault) { setState("default"); return; } // 기본 설문은 바꿔 볼 수만 있고 저장하지 않는다
    if (!manage || state === "saving") return;
    const name = h.name.trim();
    setHErr(null);
    if (h.source === "form" && !name) { setHErr({ field: "name", msg: T("form.header.error.header_name_required") }); return; }
    setState("saving");
    try {
      if (h.source !== header.source || name !== header.name || h.icon !== header.icon) {
        // 이름과 선택은 JSON, 새 아이콘 파일이 있으면 multipart 로 보낸다
        const r = await saveHeader(name);
        if (r) { setHErr(r); setState("idle"); return; }
        setFile(null);
      }
      await call("form-settings", { ...s, notify_config: cur }); setState("saved"); setDirty(false); router.refresh();
    } catch { setState("error"); }
  };
  // 위쪽 표시 저장. 서버가 오류 코드를 주면 문구로 바꿔 돌려주고, 성공이면 null
  const saveHeader = async (name: string) => {
    const fields: Record<string, string> = { form_id: formId, header_source: h.source, header_name: name };
    const r = file
      ? await fetch(`/api/console/${ws}/form-header`, { method: "POST", body: (() => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); fd.set("file", file); return fd; })() })
      : await fetch(`/api/console/${ws}/form-header`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, ...(h.icon === null ? { header_icon: null } : {}) }) });
    if (r.ok) return null;
    const code = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "";
    if (!HEADER_ERRORS.includes(code)) throw new Error(code);
    return { field: code.startsWith("header_icon") ? "icon" as const : "name" as const, msg: T(`form.header.error.${code}`) };
  };
  const archive = async () => { try { await call("form-archive", {}); router.push(`/console/${ws}`); } catch { setState("error"); } };
  const remove = async () => {
    if (!window.confirm(T("form.settings.deleteConfirm", { title }))) return;
    try { await call("form-delete", {}); router.push(`/console/${ws}`); } catch { setState("error"); }
  };

  const base = `/console/${ws}/f/${formId}`;
  const off = !manage && !isDefault;
  const status = state === "saving" ? "…" : state === "saved" ? T("form.edit.saved") : state === "error" ? T("form.edit.saveFailed") : state === "default" ? T("form.settings.defaultNoSave") : dirty ? T("form.edit.dirty") : "";
  const sw = (on: boolean, label: string, set: (v: boolean) => void, disabled = false) => (
    <input type="checkbox" className="qe-sw" role="switch" aria-label={label} checked={on} disabled={disabled || off} onChange={(e) => set(e.target.checked)} />
  );
  const rows: { name: string; ws: boolean; when: string; who: string; how: string; soon?: boolean; k: Key }[] = [
    { name: T("form.settings.n.cEmail"), ws: true, when: T("form.settings.w.reply"), who: T("form.settings.who.customer"), how: T("form.settings.how.email"), k: "customer_email" },
    { name: T("form.settings.n.cSms"), ws: true, when: T("form.settings.w.reply"), who: T("form.settings.who.customer"), how: T("form.settings.how.sms"), soon: true, k: "customer_sms" },
    { name: T("form.settings.n.member"), ws: false, when: T("form.settings.w.new"), who: T("form.settings.who.member"), how: T("form.settings.how.member"), k: "enabled" },
  ];

  return (
    <div className="qe">
      <header className="qe-top">
        <div className="qe-crumb">
          <Link href={`/console/${ws}`}><span className="qe-narrow" aria-hidden="true"><Icon name="left" /></span>{T("form.edit.crumbBack")}</Link><span aria-hidden="true" className="qe-sub">/</span>
          <label><span className="qe-sr">{T("form.edit.nameLabel")}</span><input value={title} readOnly /></label>
          <span className={`qe-chip ${isOpen ? "ok" : ""}`}>{isOpen ? T("form.edit.open") : T("form.edit.notOpen")}</span>
        </div>
        <div className="qe-end">
          <span className="qe-saved" role="status" aria-live="polite" data-state={state === "error" ? "error" : "idle"}>{status}</span>
          <button type="button" className="qe-btn" disabled={off || state === "saving" || !dirty} onClick={save}>{T("form.edit.save")}</button>
        </div>
      </header>
      <nav className="qe-tabs" role="tablist" aria-label={T("form.edit.tabs")}>
        <Link className="qe-tab" role="tab" href={base} aria-selected="false">{T("form.edit.tabQuestions")}</Link>
        <Link className="qe-tab" role="tab" href={`${base}/settings`} aria-selected="true">{T("form.edit.tabSettings")}</Link>
        {!isDefault && <Link className="qe-tab" role="tab" href={`${base}/responses`} aria-selected="false">{T("form.edit.tabResponses")}{responses != null && <span className="qr-n qe-num">{responses}</span>}</Link>}
      </nav>
      <main className="qs-body">
        <div className="qs-wrap">
          {isDefault && <p className="qs-note">{T("form.settings.defaultNote")}</p>}
          <section className="qs-sec first">
            <h2>{T("form.header.title")}</h2>
            <div className="qs-nopts" role="radiogroup" aria-label={T("form.header.title")}>
              {(["workspace", "site", "form"] as const).map((v) => {
                const pv = v === "workspace" ? { n: headerPreview.wsName, i: headerPreview.wsLogo } : v === "site" ? { n: headerPreview.siteName, i: headerPreview.siteIcon } : { n: h.name.trim(), i: h.icon };
                return (
                  <label key={v} className="qs-nopt"><span className="qs-nt"><input type="radio" name="hdr" value={v} checked={h.source === v} disabled={off} onChange={() => pickHeader({ source: v })} />{T(`form.header.${v}`)}</span>
                    <small>{T(`form.header.${v}Help`)}</small>
                    <span className="qs-hpv" aria-hidden="true"><span className="qs-ic">{pv.i ? <img src={pv.i} alt="" /> : (pv.n || "?").slice(0, 1)}</span>{pv.n ? <b>{pv.n}</b> : <b className="none">{T("form.header.namePlaceholder")}</b>}</span>
                  </label>);
              })}
            </div>
            {h.source === "form" && (
              <div className="qs-own">
                <label className="qs-frow"><span className="qs-lbl">{T("form.header.name")}</span>
                  <span className="qs-col"><input className="qs-in" value={h.name} maxLength={40} disabled={off} aria-invalid={hErr?.field === "name"} aria-describedby="hdr-name-err" onChange={(e) => pickHeader({ name: e.target.value })} />
                    <span className="qs-cnt">{[...h.name].length}/40</span>
                    {hErr?.field === "name" && <span id="hdr-name-err" className="qs-err" role="alert">{hErr.msg}</span>}</span></label>
                <div className="qs-frow tp"><span className="qs-lbl">{T("form.header.icon")}</span>
                  <div className="qs-upl"><span className="qs-big" role="img" aria-label={T("form.header.iconNow")}>{h.icon ? <img src={h.icon} alt="" /> : (h.name.trim() || "?").slice(0, 1)}</span>
                    <span className="qs-col"><span className="qs-btns">
                      <label className={`qe-btn outline xs${off ? " dis" : ""}`}>{T("form.header.change")}<input type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" className="qe-sr" disabled={off} onChange={(e) => { pickIcon(e.target.files?.[0]); e.target.value = ""; }} /></label>
                      <button type="button" className="qe-btn ghost xs" disabled={off || !h.icon} onClick={() => { setFile(null); pickHeader({ icon: null }); }}>{T("form.header.remove")}</button></span>
                      <span className={hErr?.field === "icon" ? "qs-err" : "qs-muted"} role={hErr?.field === "icon" ? "alert" : undefined}>{hErr?.field === "icon" ? hErr.msg : T("form.header.iconHelp")}</span></span></div></div>
              </div>)}
            <p className="qs-muted">{T("form.header.note")}{headerPreview.siteKey && <> <a className="qs-link" href={`https://quiry.me/console/${ws}/settings/sites/${headerPreview.siteKey}`}>{T("form.header.siteLink", { site: headerPreview.siteName })}</a></>}</p>
          </section>
          <section className="qs-sec">
            <h2>{T("form.settings.after")}</h2>
            <label className="qs-frow tp"><span className="qs-lbl">{T("form.settings.doneMsg")}</span>
              <textarea className="qs-ta" maxLength={300} value={s.done_message} disabled={off} onChange={(e) => patch({ done_message: e.target.value })} /></label>
            <label className="qs-frow"><span className="qs-lbl">{T("form.settings.popupClose")}</span>
              <select className="qs-sel" value={String(s.popup_close_seconds)} disabled={off} onChange={(e) => patch({ popup_close_seconds: e.target.value === "null" ? null : Number(e.target.value) })}>
                {CLOSE.map((c) => <option key={String(c)} value={String(c)}>{c === null ? T("form.settings.noClose") : T("form.settings.closeAfter", { n: c })}</option>)}
                {s.popup_close_seconds !== null && !(CLOSE as readonly (number | null)[]).includes(s.popup_close_seconds) && <option value={String(s.popup_close_seconds)}>{T("form.settings.closeAfter", { n: s.popup_close_seconds })}</option>}
              </select></label>
          </section>
          <section className="qs-sec">
            <h2>{T("form.settings.collect")}</h2>
            <div className="qs-tog"><span className="qs-t"><span>{T("form.settings.verify")}</span><small>{T("form.settings.verifyHelp")}</small></span>{sw(s.verify_contact, T("form.settings.verify"), (v) => patch(v ? { verify_contact: true } : { verify_contact: false, one_per_person: false, allow_draft: false }))}</div>
            <div className="qs-tog in"><span className="qs-t"><span>{T("form.settings.once")}</span><small>{T("form.settings.onceHelp")}</small></span>{sw(s.one_per_person, T("form.settings.once"), (v) => patch({ one_per_person: v }), !s.verify_contact)}</div>
            <div className="qs-tog in"><span className="qs-t"><span>{T("form.settings.draft")}</span><small>{T("form.settings.draftHelp")}</small></span>{sw(s.allow_draft, T("form.settings.draft"), (v) => patch({ allow_draft: v }), !s.verify_contact)}</div>
            <p className="qs-muted">{T("form.settings.needVerify")}</p>
          </section>
          <section className="qs-sec">
            <div className="qs-sech"><h2>{T("form.settings.notify")}</h2>
              <span className="qs-inh" role="radiogroup" aria-label={T("form.settings.notifyValue")}>
                {(["site", "custom"] as const).map((m) => <label key={m}><input type="radio" name="inh-noti" value={m} checked={(m === "custom") === custom} disabled={off} onChange={() => setNotify(m)} />{T(m === "site" ? "form.settings.sameAsSite" : "form.settings.own")}</label>)}
              </span></div>
            <p className="qs-muted">{T("form.settings.notifyHelp")}</p>
            <div className="qs-tw"><table className="qs-tb">
              <thead><tr><th>{T("form.settings.col.name")}</th><th>{T("form.settings.col.when")}</th><th>{T("form.settings.col.who")}</th><th>{T("form.settings.col.how")}</th><th>{T("form.settings.col.use")}</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.k}>
                  <td><span className="qs-nm"><b>{r.name}</b><span className="qs-chip q">{T(r.ws ? "form.settings.scopeWs" : "form.settings.scopeSite")}</span></span></td>
                  <td>{r.when}</td><td>{r.who}</td><td>{r.how}{r.soon && <> <span className="qs-chip memo">{T("form.settings.soon")}</span></>}</td>
                  <td>{custom ? sw(cur[r.k], r.name, (v) => setRow(r.k, v)) : <span className="qs-st">{T(cur[r.k] ? "form.settings.on" : "form.settings.offState")}</span>}</td>
                </tr>))}</tbody>
            </table></div>
            <a className="qs-link" href={`https://quiry.me/console/${ws}/settings/notifications`}>{T("form.settings.fromSite", { site: site.name || T("form.settings.siteWord") })}</a>
          </section>
          <section className="qs-sec">
            <h2>{T("form.settings.tidy")}</h2>
            <div className="qs-arow"><span className="qs-t"><span>{T("form.settings.archive")}</span><small>{T("form.settings.archiveHelp")}</small></span>
              <button type="button" className="qe-btn outline" disabled={!manage} onClick={archive}><Icon name="archive" />{T("form.settings.archiveBtn")}</button></div>
            <div className="qs-arow"><span className="qs-t"><span>{T("form.settings.delete")}</span><small>{T("form.settings.deleteHelp")}</small></span>
              <button type="button" className="qe-btn danger" disabled={!manage} onClick={remove}>{T("form.settings.deleteBtn")}</button></div>
          </section>
        </div>
      </main>
    </div>
  );
}
