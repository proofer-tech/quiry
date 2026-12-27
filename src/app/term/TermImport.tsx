"use client";
// 약관과 동의 목록의 동의한 고객 가져오기 자리(시안 ImportGuideTerm). 창과 토스트는 이 틀이 쥐고, 카드와 더 보기는 놓일 자리에 따로 둔다.
// 받아 둔 동의가 없으면 표 아래 카드, 있으면 머리의 더 보기로 연다. 권한이 없으면 부르는 쪽이 data 를 null 로 준다
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { ImportDialog, type DialogLabels } from "@/components/import/ImportDialog";
import { ImportUndo } from "@/components/import/ImportUndo";
import { ImportMore, ImportToast } from "@/components/import/ImportWindow";

// empty: 고른 사이트에 받아 둔 동의가 없다. undo: 24시간 안에 가져와 되돌릴 수 있는 것 가운데 가장 최근
type Data = {
  ws: string; site: string; empty: boolean; undo: { id: string; contacts: number } | null; labels: DialogLabels;
  text: Record<"more" | "undo" | "title" | "sub" | "saved", string>;
};
type Place = Data & { more: RefObject<HTMLElement | null>; card: RefObject<HTMLButtonElement | null>; open: () => void; askUndo: () => void };
const Ctx = createContext<Place | null>(null);

export function TermImport({ data, children }: { data: Data | null; children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<Data["undo"]>(null);
  const [toast, setToast] = useState<string | null>(null);
  const more = useRef<HTMLElement>(null), card = useRef<HTMLButtonElement>(null);
  const back = () => (more.current ?? card.current)?.focus();
  // 가져오거나 되돌리면 누른 버튼(카드, 더 보기)이 바뀐다. 초점을 잃었으면 남은 버튼으로 옮긴다
  const shape = data && `${data.empty}${!!data.undo}`, was = useRef(shape);
  useEffect(() => {
    if (was.current === shape) return;
    was.current = shape;
    if (document.activeElement === document.body) back();
  }, [shape]);
  if (!data) return children;
  const { labels: L, text } = data;
  const undone = () => { setOpen(false); setAsking(null); setToast(L.undo.undone); router.refresh(); requestAnimationFrame(back); };
  return (
    <Ctx.Provider value={{ ...data, more, card, open: () => { setToast(null); setAsking(null); setOpen(true); }, askUndo: () => { setToast(null); setAsking(data.undo); } }}>
      {children}
      {open && (
        <ImportDialog ws={data.ws} from="term" site={data.site} labels={L} returnFocus={data.empty ? card : more} onUndone={undone}
          onClose={(done) => {
            setOpen(false);
            const n = (v: number) => v.toLocaleString(L.num.locale);
            if (done) setToast((done.consents ? text.saved : L.run.done).replace("{n}", n(done.contacts)).replace("{m}", n(done.consents)));
            router.refresh(); // 하다가 멈춘 것도 저장한 동의는 남는다
          }} />
      )}
      {asking && <ImportUndo ws={data.ws} importId={asking.id} contacts={asking.contacts} labels={L.undo} layout="toast" app="term" onUndone={undone} onCancel={() => { setAsking(null); back(); }} />}
      {toast && <ImportToast app="term" text={toast} actions={[{ label: L.run.close, onClick: () => { setToast(null); back(); } }]} />}
    </Ctx.Provider>
  );
}

export function TermImportMore() {
  const p = useContext(Ctx);
  if (!p || (p.empty && !p.undo)) return null;
  return (
    <ImportMore app="term" label={p.text.more} button={p.more}>
      {!p.empty && <button type="button" onClick={p.open}>{p.labels.win.title}</button>}
      {p.undo && <button type="button" onClick={p.askUndo}>{p.text.undo}</button>}
    </ImportMore>
  );
}

export function TermImportCard() {
  const p = useContext(Ctx);
  if (!p?.empty) return null;
  return (
    <div className="ig ig-card" data-app="term">
      <span><b>{p.text.title}</b><small>{p.text.sub}</small></span>
      <button ref={p.card} type="button" className="ig-btn line" onClick={p.open}>{p.labels.win.title}</button>
    </div>
  );
}
