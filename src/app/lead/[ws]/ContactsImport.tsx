"use client";
// 고객 목록의 가져오기 자리(시안 ImportGuide, ImportGuideMenu, ImportGuideBack): 빈 화면의 버튼, 더 보기, 창, 토스트.
// Host 는 목록 조회가 다시 그려도 남아야 해서 화면의 맨 바깥에 둔다. 돌아온 목록은 주소의 imp=<id> 가 정한다
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { ImportDialog, type DialogLabels } from "@/components/import/ImportDialog";
import { ImportUndo } from "@/components/import/ImportUndo";
import { ImportMore, ImportToast } from "@/components/import/ImportWindow";

export type PlaceText = Record<"more" | "import" | "export" | "undo", string>;
// 24시간 안의 가장 최근 가져오기
type Recent = { id: string; contacts: number };
type Toast = { kind: "done"; n: number } | { kind: "undone" } | { kind: "ask"; recent: Recent };

const Ctx = createContext<{ open: (from: HTMLElement | null) => void; ask: (recent: Recent, from: HTMLElement | null) => void } | null>(null);

export function ContactsImportHost({ ws, labels: L, imp, children }: { ws: string; labels: DialogLabels | null; imp?: string; children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const base = `/console/${ws}`;
  const back = () => requestAnimationFrame(() => opener.current?.focus());
  // 되돌린 가져오기의 필터를 보고 있었으면 지금 목록으로 돌아간다
  const undone = (id?: string) => {
    setOpen(false); setToast({ kind: "undone" });
    if (imp && (!id || imp === id)) router.replace(base);
    router.refresh();
  };
  const value = {
    open: (from: HTMLElement | null) => { opener.current = from; setToast(null); setOpen(true); },
    ask: (recent: Recent, from: HTMLElement | null) => { opener.current = from; setToast({ kind: "ask", recent }); },
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      {L && open && (
        <ImportDialog ws={ws} from="lead" labels={L} returnFocus={opener as RefObject<HTMLElement | null>}
          onClose={(done) => {
            setOpen(false);
            if (done) { setToast({ kind: "done", n: done.contacts }); router.push(`${base}?imp=${done.import_id}`); }
            router.refresh();
          }}
          onUndone={() => undone()} />
      )}
      {L && toast?.kind === "ask" && (
        <ImportUndo key={toast.recent.id} ws={ws} importId={toast.recent.id} contacts={toast.recent.contacts} labels={L.undo} layout="toast"
          onUndone={() => undone(toast.recent.id)} onCancel={() => { setToast(null); back(); }} />
      )}
      {L && toast && toast.kind !== "ask" && (
        <ImportToast app="lead" text={toast.kind === "undone" ? L.undo.undone : L.run.done.replace("{n}", toast.n.toLocaleString(L.num.locale))} actions={[{ label: L.run.close, onClick: () => setToast(null) }]} />
      )}
    </Ctx.Provider>
  );
}

// 빈 화면의 [고객 가져오기]
export function ContactsImportButton({ label }: { label: string }) {
  const host = useContext(Ctx)!;
  return <button type="button" className="ig-btn" onClick={(e) => host.open(e.currentTarget)}>{label}</button>;
}

// 목록 머리의 더 보기. 보일 것이 없으면 부르지 않는다
export function ContactsImportMenu({ text, canImport, exportHref, recent }: { text: PlaceText; canImport: boolean; exportHref?: string; recent?: Recent }) {
  const host = useContext(Ctx)!;
  const summary = useRef<HTMLElement>(null);
  return (
    <ImportMore app="lead" label={text.more} button={summary}>
      {canImport && <button type="button" onClick={() => host.open(summary.current)}>{text.import}</button>}
      {exportHref && <a href={exportHref} download onClick={(e) => { e.currentTarget.closest("details")!.open = false; }}>{text.export}</a>}
      {canImport && recent && <button type="button" onClick={() => host.ask(recent, summary.current)}>{text.undo}</button>}
    </ImportMore>
  );
}
