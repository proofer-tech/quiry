"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { consoleApi } from "@/components/console/api";
import AvatarStack, { type AvatarStackItem } from "@/components/AvatarStack";
import { t, type Locale } from "@/lib/i18n";
import PartnerBadge from "@/components/PartnerBadge";
import ShortLink from "@/components/link/ShortLink";
import type { FormShortLink } from "@/lib/form-short-link";

export type Install = { href: string | null; domain: string; core: string | null; form: string | null };
export type Access = "anyone" | "verified" | "members" | "private";
const ACC: Access[] = ["anyone", "verified", "members", "private"];
const MODES = ["modal", "layer", "page", "embed"] as const;
// 선 1.75 아이콘(시안 FormShareWho 의 path 그대로)
const P: Record<string, React.ReactNode> = {
  anyone: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  verified: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /><path d="M15 15l1.5 1.5L20 13" /></>,
  members: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></>,
  private: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  dl: <><path d="M12 3v12m0 0-4-4m4 4 4-4" /><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></>,
  x: <path d="M18 6 6 18M6 6l12 12" />, chevron: <path d="m6 9 6 6 6-6" />, check: <path d="m5 12 5 5 9-10" />,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></>,
  link: <><path d="M10 14a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1 1" /><path d="M14 10a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1-1" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" /></>,
};
const Ic = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>;

// 공유 창(시안 FormShare, FormShareWho). 단독 주소는 form.quiry.me/f/:id. 접근 범위는 고르는 즉시 서버에 저장하고 단독 주소 제출은 서버가 막는다.
export default function FormShare({ ws, wsName, locale, formId, title, manage, initial, members, install, partner, onClose, onSaved }: {
  ws: string; wsName: string; locale: Locale; formId: string; title: string; manage: boolean; initial: Access; members: { items: AvatarStackItem[]; count: number }; install: Install; partner?: boolean; onClose: () => void; onSaved: (a: Access) => void;
}) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const [acc, setAcc] = useState<Access>(initial);
  const [menu, setMenu] = useState(false);
  const [mode, setMode] = useState<(typeof MODES)[number]>("modal");
  const [note, setNote] = useState("");
  const [qr, setQr] = useState(false);
  const [svg, setSvg] = useState("");
  const dlg = useRef<HTMLElement>(null);
  const accRef = useRef<HTMLDivElement>(null);
  // 링크 복사와 QR 은 quiry link 짧은 주소(창을 열 때 받아 온다). 받기 전이나 실패하면 단독 주소 그대로
  const [sl, setSl] = useState<FormShortLink | null>(null);
  useEffect(() => { consoleApi<{ link: FormShortLink | null }>(ws, "form-short-link", { form_id: formId }).then((r) => setSl(r.link)).catch(() => setSl(null)); }, [ws, formId]);
  const url = sl?.short ?? `https://form.quiry.me/f/${formId}`;
  const qrUrl = sl?.qr ?? url;
  const emb = mode === "embed";
  const code = emb
    ? `<div id="survey"></div>\nQuiry.form.open("${formId}", { mode: "embed", target: "#survey", values: { email: user.email } });`
    : `Quiry.form.open("${formId}", { mode: "${mode}", values: { email: user.email } });`;
  const tag = `<button data-quiry-form="${formId}">`;
  useEffect(() => { dlg.current?.focus(); }, []);
  useEffect(() => { QRCode.toString(qrUrl, { type: "svg", margin: 0, color: { dark: "#0B1020", light: "#FFFFFF" } }).then(setSvg); }, [qrUrl]);
  const save = async (kind: "png" | "svg") => {
    const href = kind === "png" ? await QRCode.toDataURL(qrUrl, { width: 1024, margin: 4 }) : URL.createObjectURL(new Blob([await QRCode.toString(qrUrl, { type: "svg", margin: 4 })], { type: "image/svg+xml" }));
    const a = document.createElement("a"); a.href = href; a.download = `quiry-form-${formId}.${kind}`; a.click();
    if (kind === "svg") URL.revokeObjectURL(href);
  };
  useEffect(() => { if (!menu) return; const d = (e: MouseEvent) => { if (!accRef.current?.contains(e.target as Node)) setMenu(false); }; document.addEventListener("mousedown", d); return () => document.removeEventListener("mousedown", d); }, [menu]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") { if (qr) setQr(false); else if (menu) setMenu(false); else onClose(); } }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [menu, qr, onClose]);

  const pick = async (a: Access) => {
    setMenu(false);
    if (a === acc) return;
    const prev = acc; setAcc(a); setNote("");
    try { await consoleApi(ws, "form-access", { form_id: formId, submit_by: a }); onSaved(a); }
    catch (e) { setAcc(prev); setNote(T((e as Error).message === "form_limit" ? "form.share.limit" : "form.share.saveFailed")); }
  };
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setNote(T("form.share.copied")); } catch { setNote(""); }
  };
  const vars = { ws: wsName, n: members.count, title };

  return (
    <>
      <div className="qsh-scrim" aria-hidden="true" onClick={onClose} />
      <section className="qsh" role="dialog" aria-modal="true" aria-labelledby="sh-t" tabIndex={-1} ref={dlg}>
        <header className="qsh-h"><h2 id="sh-t">{T("form.share.title", vars)}</h2><button type="button" className="qsh-x" aria-label={T("form.share.close")} onClick={onClose}><Ic n="x" /></button></header>
        <div className="qsh-blk">
          <h3>{T("form.share.edit")}</h3>
          <div className="qsh-who">
            <AvatarStack items={members.items} size="sm" label={T("form.share.members", vars)} />
            <span className="qsh-t"><span>{T("form.share.members", vars)}</span><small>{T("form.share.membersHelp")}</small></span>
            <a className="qsh-link" href={`https://quiry.me/console/${ws}/settings/members`}>{T("form.share.manage")}</a>
          </div>
        </div>
        <div className="qsh-blk">
          <h3>{T("form.share.who")}</h3>
          <div className="qsh-acc" ref={accRef}>
            <span className="qsh-ic"><Ic n={acc} /></span>
            <span className="qsh-t">
              <button type="button" className="qsh-dd" aria-haspopup="listbox" aria-expanded={menu} disabled={!manage} onClick={() => setMenu(!menu)}>{T(`form.share.a.${acc}`, vars)}<Ic n="chevron" /></button>
              <small>{T(`form.share.a.${acc}Help`, vars)}</small>
            </span>
            {menu && (
              <div className="qsh-menu" role="listbox" aria-label={T("form.share.who")}>
                {ACC.map((a) => (
                  <div key={a}>
                    {a === "private" && <div className="qsh-sep" role="separator" />}
                    <div className="qsh-wi" role="option" tabIndex={0} aria-selected={a === acc} onClick={() => pick(a)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(a); } }}>
                      <span className="qsh-ic"><Ic n={a} /></span>
                      <span className="qsh-t"><span>{T(`form.share.a.${a}`, vars)}</span><small>{T(`form.share.a.${a}Help`, vars)}</small></span>
                      <span className="qsh-ck"><Ic n="check" /></span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="qsh-blk">
          <div className="qsh-codeh"><h3>{T("form.share.embed")}</h3><button type="button" className="qsh-btn ghost xs" onClick={() => copy(code)}><Ic n="copy" />{T("form.share.copyCode")}</button></div>
          <div className="qsh-inst" role="list" aria-label={T("form.share.inst.label", { domain: install.domain })}>
            {([["core", install.core], ["form", install.form]] as const).map(([k, at]) => (
              <div key={k} role="listitem" className="qsh-ir">
                <span className={`qsh-st ${at ? "ok" : "no"}`} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">{at ? <path d="M20 6 9 17l-5-5" /> : <path d="M12 7v6M12 17h.01" />}</svg></span>
                <span className="qsh-t"><b>{T(`form.share.inst.${k}`)}</b><small>{at ? T("form.share.inst.on", { domain: install.domain, at }) : T(`form.share.inst.off.${k}`)}</small></span>
                {k === "form" && <a className="qsh-link" href={install.href ?? "https://quiry.me/docs/form-install"}>{T("form.share.inst.guide")}</a>}
              </div>
            ))}
          </div>
          <div className="qsh-modes" role="radiogroup" aria-label={T("form.share.mode")}>
            {MODES.map((m) => (
              <label key={m} className="qsh-md"><input type="radio" name="fmode" checked={mode === m} onChange={() => setMode(m)} />
                <span className={`qsh-th ${m[0]}`} aria-hidden="true"><i />{m === "page" && <em>form.quiry.me</em>}</span>
                <b>{T(`form.share.m.${m}`)}{m === "embed" && !partner && <PartnerBadge className="qsh-chip" label={T("form.share.m.partner")} />}</b><small>{T(`form.share.m.${m}Help`)}</small></label>
            ))}
          </div>
          <code className="qsh-code">{code}</code>
          <span className="qsh-muted">{emb ? T("form.share.embedNote", { id: formId }) : T("form.share.embedHelp")}</span>
          {!emb && <><code className="qsh-code">{tag}</code><span className="qsh-muted">{T("form.share.tagHelp")}</span></>}
        </div>
        {sl && <div className="qsh-blk"><h3>{T("link.share.title")}</h3><ShortLink short={sl.short} name={sl.name} clicks={sl.clicks} href={sl.href} locale={locale} /></div>}
        <footer className="qsh-df">
          <button type="button" className="qsh-btn outline" onClick={() => copy(url)}><Ic n="link" />{T("form.share.copyLink")}</button>
          <span className="qsh-qrw">
            {qr && (
              <div className="qsh-qrpop" role="dialog" aria-label={T("form.share.qr")}>
                <div className="qsh-qrbox" role="img" aria-label={url} dangerouslySetInnerHTML={{ __html: svg }} />
                <span className="qsh-mono">{url.replace(/^https?:\/\//, "")}</span>
                <div className="qsh-row">
                  <button type="button" className="qsh-btn outline xs" onClick={() => save("png")}><Ic n="dl" />{T("form.share.qrPng")}</button>
                  <button type="button" className="qsh-btn outline xs" onClick={() => save("svg")}><Ic n="dl" />{T("form.share.qrSvg")}</button>
                </div>
                <small>{T("form.share.qrHelp")}</small>
              </div>
            )}
            <button type="button" className="qsh-btn ghost" aria-haspopup="dialog" aria-expanded={qr} onClick={() => setQr(!qr)}><Ic n="qr" />{T("form.share.qr")}</button>
          </span>
          <span className="qsh-note" role="status" aria-live="polite">{note}</span>
          <button type="button" className="qsh-btn end" onClick={onClose}>{T("form.share.done")}</button>
        </footer>
      </section>
    </>
  );
}
