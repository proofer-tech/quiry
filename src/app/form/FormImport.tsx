"use client";
// 설문 가져오기(시안 ImportPlace 의 form). 여는 버튼, 가져오기 공용 창(파일, 이름과 사이트와 질문 확인), 만든 뒤의 토스트와 되돌리기.
// 만들면 고른 사이트의 목록으로 돌아온다
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import Icon from "@/components/console/Icon";
import { ImportColumns, ImportFileStep, ImportFoot, ImportNumbers, ImportSkipped, ImportToast, ImportWindow, type FileStepLabels } from "@/components/import/ImportWindow";
import { ImportUndo, type UndoAnswer, type UndoLabels } from "@/components/import/ImportUndo";
import { gzip } from "@/components/import/file";

type Q = { key: string; kind: string; label: string; required: boolean; from: string | null; note: string };
type Preview = { total: number; required: number; changed: number; questions: Q[]; warnings: { row: number; code: string; text: string }[] };
type File_ = { name: string; body: BodyInit; headers: Record<string, string>; importId: string };
type Toast = { kind: "done" | "ask"; id: string } | { kind: "undone" };

// 다른 사이트의 목록으로 가면 화면이 새로 그려진다. 만든 뒤의 토스트를 건네 둔다
let carried: Toast | null = null;

export default function FormImport({ ws, siteId, sites, blocked, tip, locale }: {
  ws: string; siteId: string; sites: { id: string; key: string; name: string }[]; blocked: boolean; tip: string; locale: Locale;
}) {
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File_ | null>(null), [pv, setPv] = useState<Preview | null>(null);
  const [title, setTitle] = useState(""), [site, setSite] = useState(siteId);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(() => carried);
  useEffect(() => { carried = null; }, []);

  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const F = (k: string, v?: Record<string, string | number>) => T(`form.fl.imp.${k}`, v);
  const num = (n: number) => F("count", { n: n.toLocaleString(locale === "en" ? "en-US" : "ko-KR") });
  const api = (action: string, extra: Record<string, string> = {}) => `/api/console/${ws}/form-import?${new URLSearchParams({ action, ...extra })}`;
  const fileLabels: FileStepLabels = {
    drop: F("drop"), hint: F("hint"), template: T("import.win.template"), pick: T("import.win.pick"), reading: T("import.win.reading"),
    errors: {
      format: T("import.file.format"), xlsx: T("import.file.xlsx"), tooLarge: T("import.file.tooLarge"), failed: T("import.file.failed"),
      empty: F("err.empty"), missingColumn: F("err.missingColumn"), tooManyRows: F("err.tooManyRows"),
    },
  };

  const close = () => { setOpen(false); setFile(null); setPv(null); setError(""); };
  async function upload(f: File) {
    const { body, gz } = await gzip(await f.arrayBuffer());
    const headers: Record<string, string> = gz ? { "x-gzip": "1" } : {};
    const r = await fetch(api("preview", { site_id: site }), { method: "POST", body, headers });
    const j = await r.json();
    if (!r.ok) return (j.error as string) ?? "failed";
    const name = f.name.normalize("NFC");
    setFile({ name, body, headers, importId: crypto.randomUUID() });
    setTitle(name.replace(/\.[^.]+$/, "").slice(0, 60)); setError(""); setPv(j as Preview);
  }
  async function make() {
    if (!file || !title.trim() || busy) return;
    setBusy(true); setError("");
    // 같은 import_id 로 다시 보내면 서버는 새로 만들지 않는다
    const r = await fetch(api("create", { site_id: site, title: title.trim(), name: file.name, import_id: file.importId }), { method: "POST", body: file.body, headers: file.headers }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { error?: string; import_id?: string } | null;
    setBusy(false);
    if (!r?.ok || !j?.import_id) return setError(F(j?.error === "form_limit" || j?.error === "forbidden" ? `err.${j.error}` : "err.other"));
    const done: Toast = { kind: "done", id: j.import_id };
    const to = sites.find((s) => s.id === site)!;
    if (to.id !== siteId) carried = done;
    close(); setToast(done);
    router.push(`/console/${ws}/${to.key}`);
    router.refresh();
  }

  // 되돌릴 수 있는지는 되돌릴 때 서버가 정하고, 안 되면 이유(message)를 준다
  const undo = (id: string) => async (action: "undo_preview" | "undo"): Promise<UndoAnswer> => {
    if (action === "undo_preview") return {};
    const r = await fetch(api("undo", { import_id: id }), { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as UndoAnswer | null;
    return r?.ok ? {} : { error: j?.error ?? "failed", message: j?.message };
  };
  const undoLabels: UndoLabels = {
    locale, ask: F("undoAsk"), keep: "", undo: T("import.back.undo"), undoN: "", cancel: T("import.back.cancel"), busy: T("import.back.busy"),
    undone: T("import.back.undone"), failed: T("import.back.failed"), forbidden: T("import.back.forbidden"), undo_expired: "", undo_done: "", not_found: T("import.err.notFound"),
  };
  const dismiss = { label: T("import.run.close"), onClick: () => setToast(null) };

  return (
    <div className="qf-newwrap">
      {blocked && <span className="qf-tip" role="tooltip" id="qf-imp-tip">{tip}</span>}
      <button ref={button} type="button" className="qf-btn outline" aria-disabled={blocked} aria-describedby={blocked ? "qf-imp-tip" : undefined}
        onClick={() => { if (!blocked) { setToast(null); setSite(siteId); setOpen(true); } }}><Icon name="upload" />{F("button")}</button>
      {open && (
        // 만들기는 요청 하나라 중간에 멈출 수 없다. 끝날 때까지 닫지 않는다
        <ImportWindow app="form" title={F("title")} closeLabel={T("import.win.close")} onClose={() => { if (!busy) close(); }} returnFocus={button}>
          {!pv ? (
            <ImportFileStep labels={fileLabels} templateHref={`/api/console/${ws}/form-import`} onFile={upload} />
          ) : (
            <ImportColumns
              rightLabel={T("import.run.after")}
              right={
                <ImportNumbers caption={F("cap")} value={num(pv.total)} rows={[
                  ...(pv.required ? [{ k: F("required"), v: num(pv.required) }] : []),
                  ...(pv.changed ? [{ k: F("changed"), v: num(pv.changed) }] : []),
                ]}>
                  {pv.warnings.length > 0 && <ImportSkipped label={T("import.num.skipped")} count={T("import.num.lines", { n: pv.warnings.length })}
                    lines={pv.warnings.map((w) => T("import.num.line", { n: w.row, reason: w.text }))} openText={T("import.num.open")} closeText={T("import.num.close")} />}
                </ImportNumbers>
              }
              foot={
                <ImportFoot note={F("private")} button={{ label: F("make"), disabled: busy || !title.trim() || !pv.total, onClick: () => void make() }}>
                  {(error || !pv.total) && <p className="ig-qerr" role="alert">{error || F("err.empty")}</p>}
                </ImportFoot>
              }
            >
              <div className="ig-fds">
                <label className="ig-fd"><span>{F("name")}</span><input className="ig-in" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} /></label>
                <label className="ig-fd"><span>{F("site")}</span><select className="ig-in" value={site} onChange={(e) => setSite(e.target.value)}>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              </div>
              <table className="ig-tb">
                <thead><tr><th>{F("th.q")}</th><th>{F("th.type")}</th><th>{F("th.required")}</th></tr></thead>
                <tbody>{pv.questions.map((q) => (
                  <tr key={q.key}>
                    <td>{q.label}</td>
                    <td>
                      {q.from ? F("instead", { from: q.from, to: F(`kind.${q.kind}`) }) : F(`kind.${q.kind}`)}
                      {q.from === "" && <small>{F("noKind")}</small>}
                      {q.note === T("import.qwarn.noOptions") && <small>{q.note}</small>}
                    </td>
                    <td>{F(q.required ? "yes" : "no")}</td>
                  </tr>
                ))}</tbody>
              </table>
            </ImportColumns>
          )}
        </ImportWindow>
      )}
      {toast?.kind === "ask" && (
        <ImportUndo key={toast.id} ws={ws} importId={toast.id} contacts={0} labels={undoLabels} layout="toast" app="form" request={undo(toast.id)}
          onUndone={() => { setToast({ kind: "undone" }); router.refresh(); }} onCancel={() => { setToast(null); button.current?.focus(); }} />
      )}
      {toast?.kind === "done" && <ImportToast app="form" text={F("done")} actions={[{ label: T("import.back.undo"), line: true, onClick: () => setToast({ kind: "ask", id: toast.id }) }, dismiss]} />}
      {toast?.kind === "undone" && <ImportToast app="form" text={T("import.back.undone")} actions={[dismiss]} />}
    </div>
  );
}
