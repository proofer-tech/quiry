"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/console/Icon";
import type { ImportLabels } from "@/lib/import-props";
import { gzip } from "@/components/import/file";

// 대화 기록 가져오기(문의 설정 > 기본). 파일을 올리면 서버가 미리보기(DB 에 쓰지 않음)를 만들고, 사람이 누르면 조각으로 나눠 반영한다.
// 문구는 서버가 사전에서 골라 labels 로 내려 준다(자리표시자 {n} 등을 여기서 채운다). 고객 가져오기는 components/import 의 창이 맡는다.
type Summary = { first?: { conv: string; name: string; status: string; msgs: { who: string; at: string; body: string }[] }; locked_conversations?: number; rows: number; skipped: number; locked: number; conversations: number; messages: number; contacts_created: number };
type Preview = { token: string; file_name: string; summary: Summary; chunks: number; skips: { row: number; reason: string }[] };
export type Recent = { id: string; text: string; undoable: boolean } | null;

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

export default function ImportSection({ ws, labels: L, recent, canImport }: { ws: string; labels: ImportLabels; recent: Recent; canImport: boolean }) {
  const router = useRouter();
  const base = `/api/console/${ws}/import`;
  const dlg = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pv, setPv] = useState<Preview | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const fail = (code: string | undefined, message?: string) => {
    const m: Record<string, string> = { plan_gone: L["err.planGone"], undo_expired: L["err.undoExpired"], undo_done: L["err.undoDone"], not_found: L["err.notFound"], too_large: L["err.tooLarge"] };
    setError(message ?? (code && m[code]) ?? L["err.failed"]);
  };

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(null);
    if (f.size > 10 * 1024 * 1024) return fail("too_large");
    setBusy(L.uploading);
    try {
      const { body, gz } = await gzip(await f.arrayBuffer());
      const qs = new URLSearchParams({ action: "preview", kind: "conversations", name: f.name });
      const r = await fetch(`${base}?${qs}`, { method: "POST", body, headers: gz ? { "x-gzip": "1" } : {} });
      const j = await r.json();
      if (!r.ok) return fail(j.error, j.message);
      setPv(j as Preview);
      if (!dlg.current?.open) dlg.current?.showModal();
    } catch { fail(undefined); } finally { setBusy(null); if (picker.current) picker.current.value = ""; }
  }

  async function post(action: string, data: Record<string, unknown>) {
    const r = await fetch(`${base}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, j };
  }

  async function close(cancel: boolean) {
    if (cancel && pv) await post("cancel", { token: pv.token }).catch(() => null);
    dlg.current?.close(); setPv(null); setProgress(null);
  }

  // 조각을 0번부터 차례로 보낸다. 실패하면 같은 조각을 몇 번 다시 보낸다(서버가 같은 조각의 재전송은 한 번만 반영한다)
  async function apply() {
    if (!pv) return;
    setError(null);
    const total = Math.max(pv.chunks, 1);
    let importId: string | null = null;
    for (let n = 0; n < total; n++) {
      setProgress({ done: n, total });
      let res: { ok: boolean; j: { import_id?: string; error?: string; message?: string } } | null = null;
      for (let i = 0; i < 4 && !res?.ok; i++) {
        res = await post("apply", { token: pv.token, n, import_id: importId }).catch(() => null) ?? { ok: false, j: {} };
        if (!res.ok && res.j.error && res.j.error !== "server_error") break;
      }
      if (!res?.ok) { setProgress(null); return fail(res?.j.error, res?.j.message); }
      importId = res.j.import_id ?? importId;
    }
    await close(false);
    router.refresh();
  }

  async function undo() {
    if (!recent || !window.confirm(L.undoConfirm)) return;
    setError(null); setBusy(L.undo);
    const { ok, j } = await post("undo", { import_id: recent.id });
    setBusy(null);
    if (!ok) return fail(j.error);
    router.refresh();
  }

  const s = pv?.summary;
  const applyCount = s?.conversations ?? 0;
  const linkBtn = { background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer" } as const;

  return (
    <section className="q-sec">
      <h2>{L.title}</h2>
      <span className="q-muted">{L.hint}</span>
      {canImport && (
        <div className="q-card" style={{ marginTop: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px" }}>
            <div style={{ flex: 1, minWidth: 0 }}><b>{L["conversations.title"]}</b><div className="q-muted">{L["conversations.cols"]}</div></div>
            <a className="q-btn outline" href={`${base}?template=conversations`}>{L.template}</a>
            <button type="button" className="q-btn" disabled={!!busy} onClick={() => picker.current?.click()}>{L.upload}</button>
          </div>
        </div>
      )}
      <input ref={picker} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} aria-label={L.upload} />
      {busy && <p className="q-muted" role="status">{busy}</p>}
      {error && !pv && <p className="q-err" role="alert">{error}</p>}
      {recent && (
        <p className="q-muted">
          {recent.text}{" "}
          {recent.undoable && <><button type="button" className="q-link" style={linkBtn} onClick={undo} disabled={!!busy}>{L.undo}</button> {L.undoHint}</>}
        </p>
      )}
      <dialog ref={dlg} onClose={() => setPv(null)} aria-labelledby="imp-title" className="q-dialog" style={{ margin: 0, width: "min(560px, calc(100% - 32px))", maxHeight: "calc(100% - 64px)", overflowY: "auto", color: "var(--q-ink)" }}>
        {pv && s && (
          <>
            <div className="q-dialog-head"><h2 id="imp-title">{L["preview.conversations"]}</h2><button type="button" className="q-icon-btn" aria-label={L.cancel} disabled={!!progress} onClick={() => close(true)}><Icon name="x" /></button></div>
            <div className="q-note" style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
              <b>{pv.file_name}</b><span className="q-muted">{fill(L["preview.rows"], { n: s.rows })}</span>
              <button type="button" className="q-link" style={{ ...linkBtn, marginLeft: "auto" }} disabled={!!progress} onClick={() => { close(true).then(() => picker.current?.click()); }}>{L["preview.other"]}</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              {([[s.conversations, L["preview.newConv"], 0], [s.messages, L["preview.messages"], 0], [s.contacts_created, L["preview.newContacts"], 0], [s.skipped, L["preview.skipped"], 1]] as const).map(([n, l, bad]) => (
                <div key={l} className="q-card" style={{ padding: "12px 14px" }}>
                  <b style={{ fontSize: 24, color: bad && n > 0 ? "var(--q-danger)" : undefined }}>{n}</b><div className="q-muted">{l}</div>
                </div>
              ))}
            </div>
            <p className="q-muted" style={{ margin: 0 }}>{L["preview.ruleConversations"]}</p>
            {s.first && (
              <div className="q-card" style={{ padding: "12px 14px" }}>
                <b>{L["preview.first"]}</b>
                <div className="q-muted">{fill(L["preview.firstHead"], { conv: s.first.conv, name: s.first.name, status: s.first.status })}</div>
                {s.first.msgs.map((m, i) => (
                  <div key={i} style={{ display: "flex", gap: 12, paddingTop: 6, fontSize: "var(--q-fs-help)" }}>
                    <b style={{ width: 72, flex: "none" }}>{m.who}</b><span className="q-muted" style={{ width: 112, flex: "none" }}>{m.at}</span><span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{m.body}</span>
                  </div>
                ))}
              </div>
            )}
            {s.locked > 0 && <p className="q-note warn" style={{ margin: 0 }}>{fill(L["preview.lockedConv"], { n: s.locked, c: s.locked_conversations ?? 0 })}</p>}
            {s.skipped > 0 && (
              <>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--q-fs-help)" }}>
                  <thead><tr className="q-muted"><th align="left" style={{ width: 48, padding: "8px 0", fontWeight: 400 }}>{L["preview.rowCol"]}</th><th align="left" style={{ fontWeight: 400 }}>{L["preview.reasonCol"]}</th></tr></thead>
                  <tbody>{pv.skips.map((k) => <tr key={k.row} style={{ borderTop: "var(--q-line-w) solid var(--q-line)" }}><td className="q-muted" style={{ padding: "8px 0" }}>{k.row}</td><td>{k.reason}</td></tr>)}</tbody>
                </table>
                {s.skipped > pv.skips.length && <span className="q-muted">{fill(L["preview.moreSkips"], { n: s.skipped - pv.skips.length })}</span>}
                <a className="q-link" href={`${base}?skips=${pv.token}`}>{fill(L["preview.download"], { n: s.skipped })}</a>
              </>
            )}
            <p className="q-muted" style={{ margin: 0 }}>{L["preview.noteConv"]}</p>
            {error && <p className="q-err" role="alert" style={{ margin: 0 }}>{error}</p>}
            <div className="q-actions" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="q-btn outline" disabled={!!progress} onClick={() => close(true)}>{L.cancel}</button>
              <button type="button" className="q-btn" disabled={!!progress || applyCount < 1} onClick={apply}>
                {progress ? fill(L.progress, { done: progress.done, total: progress.total }) : applyCount < 1 ? L.nothing : fill(L[applyCount === 1 ? "apply.conversations.one" : "apply.conversations"], { n: applyCount })}
              </button>
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
