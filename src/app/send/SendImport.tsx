"use client";
// 지난 발송 가져오기의 여는 자리(시안 ImportPlace 의 at send): 빈 화면의 버튼, 더 보기, 토스트와 되돌리기.
// Host 는 빈 화면이 목록으로 바뀌어도 창과 토스트가 남아야 해서 화면의 맨 바깥에 둔다
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { ImportMore, ImportToast } from "@/components/import/ImportWindow";
import { ImportUndo } from "@/components/import/ImportUndo";
import { SendImportDialog, type SendImportLabels } from "@/components/import/SendImportDialog";
import type { importSendListText } from "@/lib/import-props";

type ListText = ReturnType<typeof importSendListText>;
type Past = { id: string; sends: number };
type Toast = ({ kind: "done" | "ask" } & Past) | { kind: "undone" };

// from 은 창이나 토스트가 닫힌 뒤 초점을 돌려받을 자리다
const Ctx = createContext<{ open: (from: HTMLElement | null) => void; ask: (past: Past, from: HTMLElement | null) => void } | null>(null);

export function SendImportHost({ ws, labels, list: L, children }: { ws: string; labels: SendImportLabels; list: ListText; children: ReactNode }) {
  const router = useRouter();
  const opener = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const dismiss = { label: L.close, onClick: () => setToast(null) };
  const value = {
    open: (from: HTMLElement | null) => { opener.current = from; setToast(null); setOpen(true); },
    ask: (past: Past, from: HTMLElement | null) => { opener.current = from; setToast({ kind: "ask", ...past }); },
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      {open && (
        <SendImportDialog ws={ws} labels={labels} returnFocus={opener as RefObject<HTMLElement | null>} onClose={(done) => {
          setOpen(false);
          if (!done) return;
          setToast({ kind: "done", id: done.import_id, sends: done.sends });
          router.refresh();
        }} />
      )}
      {toast?.kind === "ask" && (
        <ImportUndo key={toast.id} ws={ws} importId={toast.id} contacts={toast.sends} labels={L.undo} layout="toast" app="send"
          onUndone={() => { setToast({ kind: "undone" }); router.refresh(); }} onCancel={() => { setToast(null); opener.current?.focus(); }} />
      )}
      {toast?.kind === "done" && (
        <ImportToast app="send" text={L.done.replace("{n}", toast.sends.toLocaleString(labels.locale))}
          actions={[{ label: L.undoBack, line: true, onClick: () => setToast({ ...toast, kind: "ask" }) }, dismiss]} />
      )}
      {toast?.kind === "undone" && <ImportToast app="send" text={L.undo.undone} actions={[dismiss]} />}
    </Ctx.Provider>
  );
}

export function SendImportButton({ label }: { label: string }) {
  const host = useContext(Ctx)!;
  return <button type="button" className="ig-btn line" onClick={(e) => host.open(e.currentTarget)}>{label}</button>;
}

// 새 메일 옆 더 보기. undo 는 24시간 안에 되돌릴 수 있는 가장 최근 가져오기
export function SendImportMenu({ text, undo }: { text: ListText; undo?: Past }) {
  const host = useContext(Ctx)!;
  const summary = useRef<HTMLElement>(null);
  return (
    <ImportMore app="send" label={text.menu} button={summary}>
      <button type="button" onClick={() => host.open(summary.current)}>{text.title}</button>
      {undo && <button type="button" onClick={() => host.ask(undo, summary.current)}>{text.menuUndo}</button>}
    </ImportMore>
  );
}
