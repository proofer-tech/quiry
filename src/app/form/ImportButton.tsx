"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import Icon from "@/components/console/Icon";
import SitePick from "@/components/console/SitePick";

type Q = { note: string; key: string; kind: string; label: string; required: boolean; hidden: boolean; options: string[] };
type Preview = { lines: number; total: number; required: number; changed: number; questions: Q[]; warnings: { row: number; code: string; text: string }[] };
const COLS = ["q", "t", "k", "r", "o", "h", "x"];
const ERRS = ["empty", "missingColumn", "tooManyRows", "too_large", "forbidden", "form_limit"];

// 설문 목록의 가져오기(시안 FormListImport, FormListImportPreview). 올리기 -> 미리 보기(쓰지 않음) -> 만들기 -> 편집 화면
export default function ImportButton({ ws, siteId, sites, blocked, tip, locale }: { locale: Locale; ws: string; siteId: string; sites: { id: string; name: string; domain: string }[]; blocked: boolean; tip: string }) {
  const dlg = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null), router = useRouter();
  const [f, setF] = useState<File | null>(null), [pv, setPv] = useState<Preview | null>(null), [title, setTitle] = useState(""), [site, setSite] = useState(siteId);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `form.fl.imp.${k}`, v);
  const api = (action: string, extra = "") => `/api/console/${ws}/form-import?action=${action}&site_id=${site}${extra}`;
  const reset = () => { setF(null); setPv(null); setErr(""); setBusy(false); if (file.current) file.current.value = ""; };
  const close = () => { dlg.current?.close(); reset(); };
  const fail = async (r: Response) => { const j = (await r.json().catch(() => ({}))) as { error?: string }; setErr(T(`err.${ERRS.includes(j.error ?? "") ? j.error : "other"}`)); setBusy(false); };

  async function pick(file: File) {
    setBusy(true); setErr(""); setF(file);
    const r = await fetch(api("preview"), { method: "POST", body: file });
    if (!r.ok) { setPv(null); return fail(r); }
    setPv((await r.json()) as Preview); setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 60)); setBusy(false);
  }
  async function make() {
    if (!f || !title.trim()) return;
    setBusy(true); setErr("");
    const r = await fetch(api("create", `&title=${encodeURIComponent(title.trim())}`), { method: "POST", body: f });
    if (!r.ok) return fail(r);
    router.push(`/console/${ws}/f/${((await r.json()) as { form_id: string }).form_id}`);
  }

  return (
    <div className="qf-newwrap">
      {blocked && <span className="qf-tip" role="tooltip" id="qf-imp-tip">{tip}</span>}
      <button type="button" className="qf-btn outline" aria-disabled={blocked} aria-describedby={blocked ? "qf-imp-tip" : undefined} onClick={() => { if (!blocked) dlg.current?.showModal(); }}><Icon name="upload" />{T("button")}</button>
      <dialog ref={dlg} className="qf-dlg" onClose={reset} aria-labelledby="qf-imp-h">
        <header className="qf-dlg-head"><h2 id="qf-imp-h">{T("title")}</h2><button type="button" className="qf-dlg-x" aria-label={T("close")} onClick={close}><Icon name="x" /></button></header>
        {!pv ? (
          <div className="qf-dlg-body">
            <p>{T("intro")}</p>
            <div className="qf-dlg-row"><strong>{T("template")}</strong><a className="qf-btn outline xs" href={`/api/console/${ws}/form-import`} download><Icon name="download" />{T("getTemplate")}</a></div>
            <table className="qf-dlg-cols"><thead><tr><th>{T("colHead")}</th><th>{T("valHead")}</th></tr></thead><tbody>{COLS.map((c, i) => <tr key={c}><td>{T(`col.${c}`)}{i < 2 && <span aria-label={T("required")}> *</span>}</td><td>{T(`col.${c}d`)}</td></tr>)}</tbody></table>
            <label className="qf-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const d = e.dataTransfer.files[0]; if (d) pick(d); }}>
              <span>{T("drop1")} <u>{T("drop2")}</u></span>
              <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const d = e.target.files?.[0]; if (d) pick(d); }} />
            </label>
            <p className="qf-dlg-help">{T("help1")}</p>
            <p className="qf-dlg-help">{T("help2")}</p>
            {busy && <p role="status">{T("reading")}</p>}
            {err && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{err}</span></div>}
            <footer className="qf-dlg-foot"><button type="button" className="qf-btn outline" onClick={close}>{T("close")}</button></footer>
          </div>
        ) : (
          <div className="qf-dlg-body">
            <div className="qf-dlg-row"><strong>{f?.name}</strong><span className="qf-dlg-lines">{T("lines", { n: pv.lines })}</span><button type="button" className="qf-btn ghost xs qf-dlg-again" onClick={reset}>{T("again")}</button></div>
            <label className="qf-dlg-field">{T("name")}<input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} /></label>
            <div className="qf-dlg-field">{T("site")}{(() => {
              const it = sites.map((s) => ({ key: s.id, name: s.name, sub: s.domain || null, icon: null, href: "#" }));
              return <SitePick locale={locale} variant="field" current={it.find((x) => x.key === site) ?? it[0]} items={it} footHref={`/console/${ws}/settings/sites/new`} onPick={setSite} />;
            })()}</div>
            <dl className="qf-dlg-stats"><div><dd>{pv.total}</dd><dt>{T("statQ")}</dt></div><div><dd>{pv.required}</dd><dt>{T("statReq")}</dt></div><div><dd>{pv.changed}</dd><dt>{T("statChanged")}</dt></div></dl>
            <ol className="qf-dlg-qs">{pv.questions.map((q, i) => {
              return <li key={q.key}><span>{i + 1}</span><div><b>{q.label}</b> <code>{q.key}</code>{q.required && <span className="qf-chip memo">{T("required")}</span>}{q.hidden && <span className="qf-chip">{T("hidden")}</span>}
                {q.note ? <small>{q.note}</small> : q.options.length > 0 && <small>{T("options", { n: q.options.length, list: q.options.join(" · ") })}</small>}</div><span className={`qf-chip qf-ty${q.note ? " memo" : ""}`}>{q.note ? T("toShort") : T(`kind.${q.kind}`)}</span></li>;
            })}</ol>
            {pv.warnings.length > 0 && <ul className="qf-dlg-warn">{pv.warnings.map((w) => <li key={`${w.row}${w.code}`}>{T("warnRow", { row: w.row, text: w.text })}</li>)}</ul>}
            <p className="qf-dlg-help">{T("privateNote")}</p>
            {pv.total === 0 && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{T("noQuestions")}</span></div>}
            {err && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{err}</span></div>}
            <footer className="qf-dlg-foot"><button type="button" className="qf-btn outline" onClick={close}>{T("cancel")}</button><button type="button" className="qf-btn" disabled={busy || !title.trim() || pv.total === 0} onClick={make}>{T("make", { n: pv.total })}</button></footer>
          </div>
        )}
      </dialog>
    </div>
  );
}
