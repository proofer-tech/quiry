"use client";
import { useState } from "react";

// 삭제 예약 안내 화면의 첨부 받기 버튼. 서명 주소(10분)를 받아 바로 내려받는다.
export default function AttachmentGet({ ws, conversation, path, name, label, fail }: { ws: string; conversation: string; path: string; name: string; label: string; fail: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  async function get() {
    setBusy(true); setErr(false);
    try {
      const r = await fetch(`/api/console/${ws}/attachment-url`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversation_id: conversation, path }) });
      const { url } = await r.json();
      if (!r.ok || !url) throw new Error("url");
      const a = document.createElement("a");
      a.href = url; a.download = name; a.click();
    } catch { setErr(true); }
    setBusy(false);
  }
  return <><button type="button" className="q-btn outline" disabled={busy} onClick={get}>{label}</button>{err && <span className="q-muted" role="alert">{fail}</span>}</>;
}
