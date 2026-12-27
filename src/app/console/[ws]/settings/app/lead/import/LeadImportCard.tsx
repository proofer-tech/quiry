"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImportDialog, type DialogLabels } from "@/components/import/ImportDialog";
import { ImportUndo } from "@/components/import/ImportUndo";
import { ImportToast } from "@/components/import/ImportWindow";

type Recent = { id: string; contacts: number; undoable: boolean; token: string | null; text: string; sub: string | null };

// 고객 가져오기 창을 여는 줄, 최근 가져오기 줄, 고객 내보내기 줄(시안 ImportGuideSettings). 권한이 없는 것은 null 로 받아 그리지 않는다
export default function LeadImportCard({ ws, imports, exports }: {
  ws: string;
  imports: { labels: DialogLabels; title: string; cols: string; template: string; upload: string; recent: Recent[] } | null;
  exports: { title: string; cols: string; download: string } | null;
}) {
  const router = useRouter(), L = imports?.labels;
  const [open, setOpen] = useState<{ resume?: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const upload = useRef<HTMLButtonElement>(null);
  const undos = useRef<Record<string, HTMLButtonElement | null>>({});
  const start = (resume?: string) => { setToast(null); setAsking(null); setOpen({ resume }); };
  // 되돌린 줄은 사라지므로 초점을 [파일 올리기]로 옮긴다
  const undone = () => { setOpen(null); setAsking(null); setToast(L!.undo.undone); upload.current?.focus(); router.refresh(); };
  const cancel = (id: string) => { setAsking(null); requestAnimationFrame(() => undos.current[id]?.focus()); };
  return (
    <>
      <div className="ig ig-imp" data-app="lead">
        {imports && (
          <div>
            <span>{imports.title}<small>{imports.cols}</small></span>
            <a className="ig-btn plain" href={`/api/console/${ws}/import?template=contacts`}>{imports.template}</a>
            <button ref={upload} type="button" className="ig-btn line" onClick={() => start()}>
              <svg className="ig-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>{imports.upload}
            </button>
          </div>
        )}
        {imports?.recent.map((r) => (
          <div key={r.id}>
            <span>{r.text}{r.sub && <small>{r.sub}</small>}</span>
            {asking === r.id ? <ImportUndo ws={ws} importId={r.id} contacts={r.contacts} labels={imports.labels.undo} layout="row" onUndone={undone} onCancel={() => cancel(r.id)} /> : (
              <>
                {r.token && <button type="button" className="ig-btn line" onClick={() => start(r.token!)}>{imports.labels.run.resume}</button>}
                {r.undoable && <button ref={(el) => { undos.current[r.id] = el; }} type="button" className="ig-btn line" onClick={() => { setToast(null); setAsking(r.id); }}>{imports.labels.run.undo}</button>}
              </>
            )}
          </div>
        ))}
        {exports && (
          <div>
            <span>{exports.title}<small>{exports.cols}</small></span>
            <a className="ig-btn line" href={`/api/console/${ws}/export?format=csv`}>{exports.download}</a>
          </div>
        )}
      </div>
      {L && open && <ImportDialog ws={ws} from="set" labels={L} resume={open.resume} returnFocus={upload} onClose={(done) => { setOpen(null); if (done) setToast(L.run.done.replace("{n}", done.contacts.toLocaleString(L.num.locale))); router.refresh(); }} onUndone={undone} />}
      {L && toast && <ImportToast app="lead" text={toast} actions={[{ label: L.run.close, onClick: () => setToast(null) }]} />}
    </>
  );
}
