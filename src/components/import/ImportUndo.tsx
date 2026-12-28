"use client";
// 가져오기 되돌리기 확인과 실행(원문 24). 끝 화면, 고객과 약관 목록의 토스트, 설정의 줄이 같이 쓴다.
// [되돌리기]를 누른 자리에서 이 컴포넌트를 그린다. 뜨면 남는 고객 수를 받아 함께 보인다.
// kept: 남는 수로 보일 값(대화는 keep_conversations). contacts 는 가져온 수다(대화는 대화 수). 묻는 문구의 {n} 이고, row 의 버튼은 여기서 남는 수를 뺀다.
// 고객이 아닌 가져오기(설문)는 request 로 자기 API 를 부른다.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ImportApp } from "./ImportWindow";

export type UndoLabels = Record<"locale" | "ask" | "keep" | "undo" | "undoN" | "cancel" | "busy" | "undone" | "failed" | "forbidden" | "undo_expired" | "undo_done" | "not_found", string>;

export type UndoAnswer = { error?: string; message?: string; keep_contacts?: number; keep_conversations?: number };

// layout: done 끝 화면, toast 화면 아래 토스트(창 밖), row 설정의 줄(버튼 둘과 안내만 그린다. 줄의 글은 부르는 쪽이 둔다).
// onUndone: 되돌린 뒤. 목록을 새로 읽고 labels.undone 토스트를 띄운다. onCancel: 확인을 닫는다(초점은 부르는 쪽이 [되돌리기]로 돌린다)
export function ImportUndo({ ws, importId, contacts, labels: L, layout, app = "lead", kept = "keep_contacts", request, onUndone, onCancel }: {
  request?: (action: "undo_preview" | "undo") => Promise<UndoAnswer>; ws: string; importId: string; contacts: number; labels: UndoLabels; layout: "done" | "toast" | "row"; app?: ImportApp; kept?: "keep_contacts" | "keep_conversations"; onUndone: () => void; onCancel: () => void;
}) {
  const [keep, setKeep] = useState<number | null>(null); // null 은 아직 받는 중
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const post = async (action: "undo_preview" | "undo"): Promise<UndoAnswer> => {
    if (request) return request(action);
    const r = await fetch(`/api/console/${ws}/import?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ import_id: importId }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as UndoAnswer | null;
    return r?.ok && j ? j : { error: j?.error ?? "failed" };
  };
  const why = (j: UndoAnswer) => j.message ?? (L as Record<string, string>)[j.error!] ?? L.failed;

  useEffect(() => {
    let on = true;
    cancel.current?.focus();
    post("undo_preview").then((j) => { if (!on) return; if (j.error) setError(why(j)); else setKeep(j[kept] ?? 0); });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws, importId]);

  const off = busy || keep === null;
  async function run() {
    if (off) return;
    setBusy(true); setError(null);
    const j = await post("undo");
    setBusy(false);
    if (j.error) return setError(why(j));
    onUndone();
  }
  const fill = (s: string, n: number) => s.replace("{n}", n.toLocaleString(L.locale));
  const note: ReactNode = error ? <small className="bad" role="alert">{error}</small> : busy ? <small role="status">{L.busy}</small> : keep ? <small>{fill(L.keep, keep)}</small> : null;
  const undone = keep === null ? 0 : contacts - keep; // 실제로 되돌리는 수. 남는 수를 받기 전이나 0이면 수 없이 적는다
  const button = (kind: "undo" | "cancel", cls: string, text: string) => (
    <button key={kind} ref={kind === "cancel" ? cancel : undefined} type="button" className={cls} aria-disabled={(kind === "undo" ? off : busy) || undefined}
      onClick={kind === "undo" ? run : () => { if (!busy) onCancel(); }}>{text}</button>
  );
  if (layout === "row") return <span className="ig ig-undo ig-acts" data-app={app}>{note}{button("cancel", "ig-btn plain", L.cancel)}{button("undo", "ig-btn", undone > 0 ? fill(L.undoN, undone) : L.undo)}</span>;
  const cls = layout === "toast" ? "ig-lk" : "ig-btn line";
  return (
    <div className={layout === "toast" ? "ig ig-toast" : "ig-undo ig-acts"} data-app={layout === "toast" ? app : undefined} role="group" aria-label={fill(L.ask, contacts)}>
      <span>{fill(L.ask, contacts)}{note}</span>
      {button("undo", cls, L.undo)}
      {button("cancel", cls, L.cancel)}
    </div>
  );
}
