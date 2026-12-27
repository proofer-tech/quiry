"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImportDialog, type DialogLabels } from "@/components/import/ImportDialog";
import { ImportUndo } from "@/components/import/ImportUndo";
import { ImportToast } from "@/components/import/ImportWindow";

type Recent = { id: string; contacts: number; undoable: boolean; token: string | null; text: string };

// 고객 가져오기 창을 여는 줄과 최근 가져오기. 시안(ImportGuideSettings)의 배치는 3fbb591d 가 맞춘다
export default function LeadImportCard({ ws, labels: L, text, recent }: {
  ws: string; labels: DialogLabels; text: { title: string; cols: string; template: string; upload: string }; recent: Recent[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<{ resume?: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const upload = useRef<HTMLButtonElement>(null);
  const undone = () => { setOpen(null); setAsking(null); setToast(true); router.refresh(); };
  const line = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: "14px 16px" } as const;
  return (
    <section className="q-sec">
      <div className="q-card">
        <div style={line}>
          <div style={{ flex: 1, minWidth: 0 }}><b>{text.title}</b><div className="q-muted">{text.cols}</div></div>
          <a className="q-btn outline" href={`/api/console/${ws}/import?template=contacts`}>{text.template}</a>
          <button ref={upload} type="button" className="q-btn" onClick={() => { setToast(false); setOpen({}); }}>{text.upload}</button>
        </div>
        {recent.map((r) => (
          <div key={r.id} style={{ ...line, borderTop: "var(--q-line-w) solid var(--q-line)" }}>
            <span style={{ flex: 1, minWidth: 0 }}>{r.text}</span>
            {asking === r.id ? <ImportUndo ws={ws} importId={r.id} contacts={r.contacts} labels={L.undo} layout="row" onUndone={undone} onCancel={() => setAsking(null)} /> : (
              <>
                {r.token && <button type="button" className="q-btn" onClick={() => { setToast(false); setOpen({ resume: r.token! }); }}>{L.run.resume}</button>}
                {r.undoable && <button type="button" className="q-btn outline" onClick={() => setAsking(r.id)}>{L.run.undo}</button>}
              </>
            )}
          </div>
        ))}
      </div>
      {open && <ImportDialog ws={ws} from="set" labels={L} resume={open.resume} returnFocus={upload} onClose={() => { setOpen(null); router.refresh(); }} onUndone={undone} />}
      {toast && <ImportToast app="lead" text={L.undo.undone} actions={[{ label: L.run.close, onClick: () => setToast(false) }]} />}
    </section>
  );
}
