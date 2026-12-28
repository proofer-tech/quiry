"use client";
// 응답 가져오기를 여는 자리(시안 ImportPlace 의 res): 빈 화면의 버튼, 더 보기, 토스트와 되돌리기. 창은 components/import/ImportResponses.
// Host 는 빈 화면이 표로 바뀌어도 창과 토스트가 남아야 해서 두 화면의 바깥에 둔다
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import { ImportResponses, type ResponsesLabels } from "@/components/import/ImportResponses";
import { ImportMore, ImportToast } from "@/components/import/ImportWindow";
import { ImportUndo, type UndoLabels } from "@/components/import/ImportUndo";

type Toast = { kind: "done" | "ask"; id: string; n: number } | { kind: "undone" };

// from 은 창이나 토스트가 닫힌 뒤 초점을 돌려받을 자리다
const Ctx = createContext<{ open: (from: HTMLElement | null) => void; ask: (id: string, n: number, from: HTMLElement | null) => void } | null>(null);

export function ResponsesImportHost({ locale, ws, formId, labels, undoLabels, planHref, children }: {
  locale: Locale; ws: string; formId: string; labels: ResponsesLabels; undoLabels: UndoLabels; planHref: string; children: ReactNode;
}) {
  const router = useRouter();
  const opener = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const value = {
    open: (from: HTMLElement | null) => { opener.current = from; setToast(null); setOpen(true); },
    ask: (id: string, n: number, from: HTMLElement | null) => { opener.current = from; setToast({ kind: "ask", id, n }); },
  };
  const dismiss = { label: t(locale, "import.run.close"), onClick: () => setToast(null) };
  return (
    <Ctx.Provider value={value}>
      {children}
      {open && (
        <ImportResponses ws={ws} formId={formId} labels={labels} planHref={planHref} returnFocus={opener as RefObject<HTMLElement | null>}
          onClose={(saved, done) => { setOpen(false); if (done) setToast({ kind: "done", ...done }); if (saved) router.refresh(); }} />
      )}
      {toast?.kind === "done" && (
        <ImportToast app="form" text={t(locale, "import.resp.done", { n: toast.n.toLocaleString(undoLabels.locale) })}
          actions={[{ label: t(locale, "import.back.undo"), line: true, onClick: () => setToast({ ...toast, kind: "ask" }) }, dismiss]} />
      )}
      {toast?.kind === "ask" && (
        <ImportUndo key={toast.id} ws={ws} importId={toast.id} contacts={toast.n} labels={undoLabels} layout="toast" app="form"
          onUndone={() => { setToast({ kind: "undone" }); router.refresh(); }} onCancel={() => { setToast(null); opener.current?.focus(); }} />
      )}
      {toast?.kind === "undone" && <ImportToast app="form" text={t(locale, "import.back.undone")} actions={[dismiss]} />}
    </Ctx.Provider>
  );
}

// 받은 응답이 없는 화면의 [응답 가져오기]
export function ResponsesImportButton({ label }: { label: string }) {
  const host = useContext(Ctx)!;
  return <button type="button" className="ig-btn line" onClick={(e) => host.open(e.currentTarget)}>{label}</button>;
}

// CSV 내려받기 옆 더 보기. undo 는 24시간 안에 되돌릴 수 있는 가장 최근 가져오기와 그 응답 수
export function ResponsesImportMenu({ text, undo }: { text: Record<"more" | "import" | "undo", string>; undo?: { id: string; n: number } }) {
  const host = useContext(Ctx)!;
  const summary = useRef<HTMLElement>(null);
  return (
    <ImportMore app="form" label={text.more} button={summary}>
      <button type="button" onClick={() => host.open(summary.current)}>{text.import}</button>
      {undo && <button type="button" onClick={() => host.ask(undo.id, undo.n, summary.current)}>{text.undo}</button>}
    </ImportMore>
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
