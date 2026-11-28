"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { consoleApi } from "./api";

export default function ContactEditor({ ws, contactId, name, memo, canEdit }: { ws: string; contactId: string; name: string | null; memo: string | null; canEdit: boolean }) {
  const router = useRouter();
  const [n, setN] = useState(name ?? "");
  const [m, setM] = useState(memo ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const dirty = n !== (name ?? "") || m !== (memo ?? "");

  if (!canEdit) {
    return (
      <>
        <h3>메모</h3>
        <p style={{ whiteSpace: "pre-wrap" }}>{memo || <span className="q-none">없음</span>}</p>
      </>
    );
  }
  return (
    <>
      <h3>이름과 메모</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <label className="sr-only" htmlFor={`cn-${contactId}`}>이름</label>
        <input id={`cn-${contactId}`} className="q-input sm" placeholder="이름" value={n} maxLength={100} onChange={(e) => { setN(e.target.value); setMsg(null); }} />
        <label className="sr-only" htmlFor={`cm-${contactId}`}>고객 메모</label>
        <textarea id={`cm-${contactId}`} className="q-textarea" style={{ minHeight: 72 }} placeholder="팀이 보는 고객 메모" value={m} maxLength={4000} onChange={(e) => { setM(e.target.value); setMsg(null); }} />
        <div className="q-actions">
          <span className="q-muted" role="status">{msg}</span>
          <button className="q-btn outline end" disabled={!dirty || busy} aria-busy={busy} onClick={() => start(async () => {
            try { await consoleApi(ws, "contact-edit", { contact_id: contactId, name: n, memo: m }); setMsg("저장했습니다"); router.refresh(); }
            catch (e) { setMsg((e as Error).message); }
          })}>{busy ? "저장 중" : "저장"}</button>
        </div>
      </div>
    </>
  );
}
