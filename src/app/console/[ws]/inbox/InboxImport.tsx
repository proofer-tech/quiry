"use client";
// 받은 문의의 가져오기 자리(시안 ImportPlace): 시작하기 칸의 여는 줄, 창, 끝난 뒤 토스트.
// 가져오면 시작하기 칸이 사라지므로 Host 는 화면의 맨 바깥에 둔다
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { ConversationImport, type ConversationImportLabels } from "@/components/import/ConversationImport";
import { ImportToast } from "@/components/import/ImportWindow";

const Ctx = createContext<{ labels: ConversationImportLabels; open: (from: HTMLElement) => void } | null>(null);

// labels 가 없으면(권한 없음, 잠김) 여는 줄도 없다
export function InboxImportHost({ ws, labels: L, children }: { ws: string; labels: ConversationImportLabels | null; children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Ctx.Provider value={L && { labels: L, open: (from) => { opener.current = from; setDone(null); setOpen(true); } }}>
      {children}
      {L && open && (
        <ConversationImport ws={ws} labels={L} returnFocus={opener as RefObject<HTMLElement | null>}
          onClose={(r) => {
            setOpen(false);
            // 가져온 대화는 대부분 종료라 종료 탭으로 간다
            if (r) { setDone(r.conversations); router.push(`/console/${ws}/inbox?f=all&s=closed`); }
            router.refresh();
          }} />
      )}
      {L && done !== null && (
        <ImportToast app="inbox" text={(done === 1 ? L.place.doneOne : L.place.done).replace("{n}", done.toLocaleString(L.text.locale))}
          actions={[{ label: L.win.close, onClick: () => setDone(null) }]} />
      )}
    </Ctx.Provider>
  );
}

export function InboxImportRow() {
  const host = useContext(Ctx);
  if (!host) return null;
  const P = host.labels.place;
  return (
    <div className="ig ig-move" data-app="inbox">
      <div className="ig-go-head">{P.head}</div>
      <button type="button" className="ig-go" onClick={(e) => host.open(e.currentTarget)}>
        <i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5M4 20h16" /></svg></i>
        <span>{P.title}<small>{P.sub}</small></span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </button>
    </div>
  );
}
