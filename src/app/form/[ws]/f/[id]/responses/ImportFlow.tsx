"use client";
import Icon from "@/components/console/Icon";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import { ImportResponses, type ResponsesLabels } from "@/components/import/ImportResponses";

const ERR = (L: Locale, c: string) => (["undo_expired", "undo_done", "forbidden"].includes(c) ? t(L, `form.res.imp.err.${c}`) : null);

// 응답 가져오기를 여는 버튼. 창은 components/import/ImportResponses
export default function ImportFlow({ locale, ws, formId, labels, planHref }: { locale: Locale; ws: string; formId: string; labels: ResponsesLabels; planHref: string }) {
  const router = useRouter();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={btn} type="button" className="qe-btn ghost" onClick={() => setOpen(true)}><Icon name="upload" />{t(locale, "form.res.imp.btn")}</button>
      {open && <ImportResponses ws={ws} formId={formId} labels={labels} planHref={planHref} returnFocus={btn} onClose={(saved) => { setOpen(false); if (saved) router.refresh(); }} />}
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
