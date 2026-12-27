"use client";
import Icon from "@/components/console/Icon";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";

// 응답 가져오기 3단계(시안 FormResponsesImport, FormResponsesImportPreview): 템플릿과 올리기 -> 미리 보기 -> 반영.
// 서버는 /api/console/[ws]/import(kind=form_responses)의 preview, apply, cancel, undo 를 쓴다.
type Q = { key: string; label: string; kind: string; hidden: boolean };
type Summary = { rows: number; contacts_created: number; skipped: number; responses?: number; form_cols?: { mapped: string[]; unmapped: string[]; time: boolean }; first_resp?: { at: string; name: string | null; answers: { label: string; value: string }[] } };
type Preview = { token: string; file_name: string; summary: Summary; chunks: number; skips: { row: number; reason: string }[] };

const ERR = (L: Locale, c: string) => (["plan_gone", "too_large", "forbidden", "undo_expired", "undo_done", "order"].includes(c) ? t(L, `form.res.imp.err.${c}`) : null);
const KIND_VAL = ["email", "longtext", "choice", "multi"];

async function gzip(buf: ArrayBuffer): Promise<{ body: BodyInit; gz: boolean }> {
  if (typeof CompressionStream === "undefined") return { body: buf, gz: false };
  return { body: await new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(), gz: true };
}

export default function ImportFlow({ locale, ws, formId, title, questions }: { locale: Locale; ws: string; formId: string; title: string; questions: Q[] }) {
  const router = useRouter();
  const base = `/api/console/${ws}/import`;
  const dlg = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [pv, setPv] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const fail = (code?: string, message?: string) => setError(message ?? (code && ERR(locale, code)) ?? t(locale, "form.res.imp.err.default"));
  const post = async (action: string, data: Record<string, unknown>) => {
    const r = await fetch(`${base}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    return { ok: r.ok, j: await r.json().catch(() => ({})) as { import_id?: string; error?: string; message?: string } };
  };

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(null);
    if (f.size > 10 * 1024 * 1024) return fail("too_large");
    setBusy(t(locale, "form.res.imp.uploading"));
    try {
      const { body, gz } = await gzip(await f.arrayBuffer());
      const r = await fetch(`${base}?action=preview&kind=form_responses&form_id=${formId}&name=${encodeURIComponent(f.name)}`, { method: "POST", body, headers: gz ? { "x-gzip": "1" } : {} });
      const j = await r.json();
      if (!r.ok) return fail(j.error, j.message);
      setPv(j as Preview);
    } catch { fail(); } finally { setBusy(null); if (picker.current) picker.current.value = ""; }
  }

  async function close(cancel: boolean) {
    if (cancel && pv) await post("cancel", { token: pv.token }).catch(() => null);
    dlg.current?.close(); setPv(null); setError(null);
  }

  // 조각을 0번부터 차례로 보낸다. 실패한 조각은 몇 번 다시 보낸다(서버가 같은 조각의 재전송은 한 번만 반영한다)
  async function apply() {
    if (!pv) return;
    setError(null);
    const total = Math.max(pv.chunks, 1);
    let importId: string | null = null;
    for (let n = 0; n < total; n++) {
      setBusy(t(locale, "form.res.imp.applying", { n: n + 1, total }));
      let res: { ok: boolean; j: { import_id?: string; error?: string; message?: string } } | null = null;
      for (let i = 0; i < 4 && !res?.ok; i++) {
        res = await post("apply", { token: pv.token, n, import_id: importId }).catch(() => null) ?? { ok: false, j: {} };
        if (!res.ok && res.j.error && res.j.error !== "server_error") break;
      }
      if (!res?.ok) { setBusy(null); return fail(res?.j.error, res?.j.message); }
      importId = res.j.import_id ?? importId;
    }
    setBusy(null);
    await close(false);
    router.refresh();
  }

  const s = pv?.summary;
  const n = s?.responses ?? 0;
  return (
    <>
      <button type="button" className="qe-btn ghost" onClick={() => dlg.current?.showModal()}><Icon name="upload" />{t(locale, "form.res.imp.btn")}</button>
      <dialog ref={dlg} className="ip-dlg" aria-labelledby="ip-title" onCancel={(e) => { e.preventDefault(); void close(true); }}>
        <header className="ip-head"><h2 id="ip-title">{t(locale, "form.res.imp.title")}</h2><button type="button" className="ip-x" aria-label={t(locale, "form.res.imp.close")} onClick={() => close(true)}>×</button></header>
        {!pv || !s ? (
          <>
            <p className="ip-lead">{t(locale, "form.res.imp.lead")}</p>
            <div className="tpl">
              <div className="tpl-h"><b>{t(locale, "form.res.imp.tplTitle", { title })}</b><a className="qe-btn outline xs" href={`${base}?template=form_responses&form_id=${formId}`}><Icon name="download" />{t(locale, "form.res.imp.tplGet")}</a></div>
              <table>
                <thead><tr><th>{t(locale, "form.res.imp.colCol")}</th><th>{t(locale, "form.res.imp.colVal")}</th></tr></thead>
                <tbody>
                  <tr><td>{t(locale, "form.res.imp.colTime")}</td><td className="v"><code>2026-11-27 13:52</code> {t(locale, "form.res.imp.timeEmpty")}</td></tr>
                  {questions.map((k) => (
                    <tr key={k.key}><td>{k.label || k.key}<span className="k">{k.key}</span>{k.kind === "email" && <span className="need" aria-label={t(locale, "form.res.imp.custLink")}>*</span>}</td><td className="v">{KIND_VAL.includes(k.kind) ? t(locale, `form.res.imp.val.${k.kind}`) : t(locale, k.hidden ? "form.res.imp.val.hidden" : "form.res.imp.val.text")}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={`drop${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void onFile(e.dataTransfer.files[0]); }}>
              <span aria-hidden="true"><Icon name="upload" /></span>
              <b>{busy ?? <>{t(locale, "form.res.imp.drop1")} <button type="button" className="link" onClick={() => picker.current?.click()}>{t(locale, "form.res.imp.drop2")}</button></>}</b>
              <span>{t(locale, "form.res.imp.dropHint")}</span>
              <input ref={picker} type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
            <p className="ip-note">{t(locale, "form.res.imp.note1")}</p>
            {error && <p className="ip-err-t" role="alert">{error}</p>}
            <div className="ip-acts"><button type="button" className="qe-btn outline" onClick={() => close(true)}>{t(locale, "form.res.imp.close")}</button></div>
          </>
        ) : (
          <>
            <div className="ip-file"><b>{pv.file_name}</b><span className="qf-num">{t(locale, "form.res.imp.rows", { n: s.rows + 1 })}</span><button type="button" className="link" disabled={!!busy} onClick={async () => { await post("cancel", { token: pv.token }).catch(() => null); setPv(null); }}>{t(locale, "form.res.imp.another")}</button></div>
            <div className="ip-sum">
              <div><b>{n}</b><span>{t(locale, "form.res.imp.sumResp")}</span></div>
              <div><b>{s.contacts_created}</b><span>{t(locale, "form.res.imp.sumNew")}</span></div>
              {/* ponytail: 이어진 고객은 응답 수에서 새 고객을 뺀 값. 한 고객의 응답이 여럿이면 실제보다 크다. 정확히 세려면 계획에 고객 수를 담는다 */}
              <div><b>{Math.max(0, n - s.contacts_created)}</b><span>{t(locale, "form.res.imp.sumLinked")}</span></div>
              <div className={s.skipped ? "warn" : undefined}><b>{s.skipped}</b><span>{t(locale, "form.res.imp.sumSkip")}</span></div>
            </div>
            {s.form_cols && (
              <div className="ip-map" aria-label={t(locale, "form.res.imp.mapped")}>
                {s.form_cols.time && <span className="chip ok">{t(locale, "form.res.imp.colTime")}</span>}
                {s.form_cols.mapped.map((m) => <span key={m} className="chip ok">{m}</span>)}
                {s.form_cols.unmapped.map((u) => <span key={u} className="chip">{t(locale, "form.res.imp.unmapped", { name: u })}</span>)}
              </div>
            )}
            {s.first_resp && (
              <div className="ip-resp">
                <div className="ip-conv-h"><b>{t(locale, "form.res.imp.first")}</b><span>{s.first_resp.at}{s.first_resp.name ? ` · ${s.first_resp.name}` : ""}</span></div>
                <dl>{s.first_resp.answers.map((a) => <><dt key={`t${a.label}`}>{a.label}</dt><dd key={`d${a.label}`}>{a.value}</dd></>)}</dl>
              </div>
            )}
            {s.skipped > 0 && (
              <>
                <table className="ip-err">
                  <thead><tr><th>{t(locale, "form.res.imp.skipRow")}</th><th>{t(locale, "form.res.imp.skipWhy")}</th></tr></thead>
                  <tbody>{pv.skips.map((k) => <tr key={k.row}><td>{k.row}</td><td>{k.reason}</td></tr>)}</tbody>
                </table>
                <a className="ip-more" href={`${base}?skips=${pv.token}`} download>{t(locale, "form.res.imp.skipCsv", { n: s.skipped })}</a>
              </>
            )}
            <p className="ip-note">{t(locale, "form.res.imp.note2")}</p>
            {error && <p className="ip-err-t" role="alert">{error}</p>}
            <div className="ip-acts"><button type="button" className="qe-btn outline" disabled={!!busy} onClick={() => close(true)}>{t(locale, "form.res.imp.cancel")}</button><button type="button" className="qe-btn" disabled={!!busy || n === 0} onClick={apply}>{busy ?? t(locale, "form.res.imp.go", { n })}</button></div>
          </>
        )}
      </dialog>
    </>
  );
}

// 반영 직후 응답 표 위의 되돌리기 띠(시안 FormResponsesImported)
export function ImportedBand({ locale, ws, importId, text, until }: { locale: Locale; ws: string; importId: string; text: string; until: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function undo() {
    if (!window.confirm(t(locale, "form.res.imp.undoConfirm"))) return;
    setBusy(true); setError(null);
    const r = await fetch(`/api/console/${ws}/import?action=undo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ import_id: importId }) }).catch(() => null);
    const j = await r?.json().catch(() => ({})) as { error?: string } | undefined;
    setBusy(false);
    if (!r?.ok) return setError((j?.error && ERR(locale, j.error)) || t(locale, "form.res.imp.err.undo"));
    router.refresh();
  }
  return (
    <div className="impd" role="status"><Icon name="tick" /><span>{text}</span><small>{t(locale, "form.res.imp.until", { until })}</small><button type="button" disabled={busy} onClick={undo}>{t(locale, "form.res.imp.undo")}</button>{error && <em role="alert">{error}</em>}</div>
  );
}

// 가져온 응답의 대화 칸(시안 FormResponsesImported): 누르면 그 고객과 대화를 열고 인박스로 간다
export function OpenConv({ locale, ws, responseId, inbox, cls = "opc", label }: { locale: Locale; ws: string; responseId: string; inbox: string; cls?: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function open() {
    setBusy(true); setError(null);
    const r = await fetch(`/api/console/${ws}/form-response-open`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ response_id: responseId }) }).catch(() => null);
    const j = await r?.json().catch(() => ({})) as { conversation_id?: string; error?: string } | undefined;
    if (r?.ok && j?.conversation_id) { window.location.href = `${inbox}${j.conversation_id}`; return; }
    setBusy(false);
    setError(j?.error === "no_contact" ? t(locale, "form.res.imp.noContact") : t(locale, "form.res.imp.openFail"));
  }
  return <><button type="button" className={cls} disabled={busy} onClick={open}>{label ?? t(locale, "form.res.imp.openConv")}</button>{error && <span className="dim opc-e" role="alert"> {error}</span>}</>;
}
