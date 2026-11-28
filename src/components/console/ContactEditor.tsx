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
      <div className="qc-side-sec">
        <h3>메모</h3>
        <p className="qc-memo">{memo || <span className="qc-muted">메모가 없습니다</span>}</p>
      </div>
    );
  }
  return (
    <div className="qc-side-sec">
      <h3>이름과 메모</h3>
      <div className="qc-form">
        <input className="qc-input sm" placeholder="이름" value={n} maxLength={100} onChange={(e) => setN(e.target.value)} />
        <textarea className="qc-input sm" rows={3} placeholder="팀이 보는 고객 메모" value={m} maxLength={4000} onChange={(e) => setM(e.target.value)} />
        <div className="qc-row-end">
          <span className="qc-muted">{msg}</span>
          <button className="qc-btn ghost sm" disabled={!dirty || busy} onClick={() => start(async () => {
            try { await consoleApi(ws, "contact-edit", { contact_id: contactId, name: n, memo: m }); setMsg("저장했습니다"); router.refresh(); }
            catch (e) { setMsg((e as Error).message); }
          })}>저장</button>
        </div>
      </div>
    </div>
  );
}
