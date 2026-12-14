"use client";
import { useState } from "react";
import { requestReleaseAction } from "./actions";

// 발송 목록 위 알림(시안 NewsListStatus). 문구는 서버가 풀어서 넘긴다. 정지(vio)에만 해제 요청 입력이 붙는다.
export type NoticeView = { tone: "dg" | "warn" | "info"; title: string; body: string; ask?: { label: string; ph: string; send: string; sent: string; fail: string }; link?: { href: string; label: string } };

export function StatusNotice({ ws, v }: { ws: string; v: NoticeView }) {
  const [open, setOpen] = useState(false), [note, setNote] = useState(""), [st, setSt] = useState<"idle" | "busy" | "sent" | "fail">("idle");
  const a = v.ask;
  return (
    <div className={`sd-banner ${v.tone}`} role="status"><div>
      <b>{v.title}</b>{v.body}
      {st === "sent" && a && <><br />{a.sent}</>}
      {st !== "sent" && a && !open && <><br /><button type="button" className="sd-btn" onClick={() => setOpen(true)}>{a.label}</button></>}
      {st !== "sent" && a && open && (
        <form style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }} onSubmit={async (e) => { e.preventDefault(); setSt("busy"); setSt((await requestReleaseAction(ws, note)).ok ? "sent" : "fail"); }}>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={a.ph} rows={3} maxLength={2000} required />
          <span><button type="submit" className="sd-btn" disabled={st === "busy" || !note.trim()}>{a.send}</button></span>
          {st === "fail" && <span role="alert">{a.fail}</span>}
        </form>
      )}
      {v.link && <><br /><a className="sd-link" href={v.link.href}>{v.link.label}</a></>}
    </div></div>
  );
}
