"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { cancelSendAction } from "../../../actions";

// 예약 취소: 확인 창을 거쳐 임시 저장으로 돌린다(받는 사람 목록은 지워지고 다시 고른다)
export function CancelButton({ ws, id, T }: { ws: string; id: string; T: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" className="sd-btn outline" onClick={() => setOpen(true)}>{T.cancel}</button>
      {open && (<>
        <div className="sd-scrim" onClick={() => setOpen(false)} />
        <div className="sd-confirm" role="alertdialog" aria-label={T.cancelTitle}>
          <h2>{T.cancelTitle}</h2><p>{T.cancelBody}</p>
          <div className="acts"><button type="button" className="sd-btn outline" onClick={() => setOpen(false)}>{T.cancelNo}</button>
            <button type="button" className="sd-btn danger-fill" disabled={busy} onClick={async () => { setBusy(true); const r = await cancelSendAction(ws, id); setBusy(false); if (r.ok) { router.refresh(); } setOpen(false); }}>{T.cancelYes}</button></div>
        </div></>)}
    </>
  );
}
