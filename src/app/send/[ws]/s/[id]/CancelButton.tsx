"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { cancelSendAction } from "../../../actions";

// 예약 취소: 확인 창을 거쳐 임시 저장으로 돌린다(받는 사람 목록은 지워지고 다시 고른다).
// 약관 고지는 취소하면 발송이 없어지므로 back 으로 돌아갈 화면을 준다
export function CancelButton({ ws, id, T, back, small }: { ws: string; id: string; T: Record<string, string>; back?: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" className={`sd-btn outline${small ? " xs" : ""}`} onClick={() => { setBad(false); setOpen(true); }}>{T.cancel}</button>
      {open && (<>
        <div className="sd-scrim" onClick={() => setOpen(false)} />
        <div className="sd-confirm" role="alertdialog" aria-label={T.cancelTitle}>
          <h2>{T.cancelTitle}</h2><p>{T.cancelBody}</p>
          {bad && <p className="err" role="alert">{T.cancelFail}</p>}
          <div className="acts"><button type="button" className="sd-btn outline" onClick={() => setOpen(false)}>{T.cancelNo}</button>
            <button type="button" className="sd-btn danger-fill" disabled={busy} onClick={async () => { setBusy(true); setBad(false); const r = await cancelSendAction(ws, id).catch(() => ({ ok: false })); setBusy(false); if (!r.ok) { setBad(true); return; } setOpen(false); if (back) router.push(back); router.refresh(); }}>{T.cancelYes}</button></div>
        </div></>)}
    </>
  );
}
