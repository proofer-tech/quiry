"use client";
// 문의 설정 > 기본의 "지난 대화 가져오기" 줄(시안 SettingsGeneral). 창은 받은 문의의 빈 화면과 같은 것이다.
// 되돌리기는 누른 줄에서 되묻고, 끝난 뒤의 토스트에서도 되돌린다
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConversationImport, ConversationImportToast, type ConversationDone, type ConversationImportLabels } from "@/components/import/ConversationImport";
import { ImportUndo } from "@/components/import/ImportUndo";
import { ImportToast } from "@/components/import/ImportWindow";

export type ConversationImportRow = { id: string; conversations: number; undoable: boolean; text: string; sub: string | null };

export default function ConversationImportSection({ ws, labels: L, title, row, sub, template, upload, recent }: {
  ws: string; labels: ConversationImportLabels; title: string; row: string; sub: string; template: string; upload: string; recent: ConversationImportRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<ConversationDone | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const undos = useRef<Record<string, HTMLButtonElement | null>>({});
  const quiet = () => { setDone(null); setUndone(false); setAsking(null); };
  return (
    <section className="q-sec">
      <h2>{title}</h2>
      <div className="ig ig-imp set" data-app="inbox">
        <div>
          <span><b>{row}</b><small>{sub}</small></span>
          <a className="ig-btn plain" href={`/api/console/${ws}/import?template=conversations`}>{template}</a>
          <button ref={opener} type="button" className="ig-btn line" onClick={() => { quiet(); setOpen(true); }}>{upload}</button>
        </div>
        {recent.map((r) => (
          <div key={r.id}>
            <span><b>{r.text}</b>{r.sub && <small>{r.sub}</small>}</span>
            {asking === r.id ? (
              // 되돌린 줄은 사라지므로 초점을 [파일 올리기]로 옮긴다
              <ImportUndo ws={ws} importId={r.id} contacts={r.conversations} labels={L.undo} layout="row" app="inbox" kept="keep_conversations"
                onUndone={() => { quiet(); setUndone(true); opener.current?.focus(); router.refresh(); }}
                onCancel={() => { setAsking(null); requestAnimationFrame(() => undos.current[r.id]?.focus()); }} />
            ) : r.undoable && <button ref={(el) => { undos.current[r.id] = el; }} type="button" className="ig-btn line" onClick={() => { quiet(); setAsking(r.id); }}>{L.undo.undo}</button>}
          </div>
        ))}
      </div>
      {open && <ConversationImport ws={ws} labels={L} returnFocus={opener} onClose={(r) => { setOpen(false); if (r) setDone(r); router.refresh(); }} />}
      {done && <ConversationImportToast key={done.import_id} ws={ws} labels={L} done={done} onUndone={() => router.refresh()} onClose={() => setDone(null)} />}
      {undone && <ImportToast app="inbox" text={L.undo.undone} actions={[{ label: L.win.close, onClick: () => setUndone(false) }]} />}
    </section>
  );
}
