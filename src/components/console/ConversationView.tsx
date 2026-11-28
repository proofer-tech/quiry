"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { consoleApi } from "./api";
import { fmtDay, fmtFull, fmtTime } from "./fmt";

type Member = { id: string; email: string; name: string | null; avatar_url: string | null };
type Msg = { id: string; sender_type: string; sender_account_id: string | null; kind: string; body: string; created_at: string };
type Detail = {
  conversation: { id: string; status: string; assignee_account_id: string | null; snoozed_until: string | null; page_url: string | null; spot: string | null; created_at: string; has_full_history: boolean; source: string; operator_unread_count: number; contact_last_read_at: string | null };
  messages: Msg[];
  contact: { label: string } | null;
  viewers: string[];
};
type Perms = { reply: boolean; note: boolean; assign: boolean; status: boolean };

const SNOOZE = [["1시간", 1], ["3시간", 3], ["내일 오전 9시", -1], ["3일", 72]] as const;

function snoozeUntil(h: number) {
  if (h > 0) return new Date(Date.now() + h * 3600_000).toISOString();
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
  const offset = new Date().getTime() - new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" })).getTime();
  return new Date(d.getTime() + offset).toISOString();
}

export default function ConversationView({ ws, detail, members, me, perms }: { ws: string; detail: Detail; members: Member[]; me: string; perms: Perms }) {
  const router = useRouter();
  const c = detail.conversation;
  const [mode, setMode] = useState<"message" | "note">(perms.reply ? "message" : "note");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  const nameOf = (id: string | null) => { const m = members.find((x) => x.id === id); return m?.name ?? m?.email ?? "운영자"; };

  // 열면 읽음 처리, 보는 동안 20초마다 접속 신호
  useEffect(() => {
    consoleApi(ws, "read", { conversation_id: c.id }).catch(() => {});
    const ping = () => { if (document.visibilityState === "visible") consoleApi(ws, "presence", { conversation_id: c.id }).catch(() => {}); };
    ping();
    const id = setInterval(ping, 20_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", ping);
      navigator.sendBeacon?.(`/api/console/${ws}/presence-leave`, new Blob([JSON.stringify({ conversation_id: c.id })], { type: "application/json" }));
    };
  }, [ws, c.id]);

  // 새 메시지가 오면 읽음 처리를 다시
  useEffect(() => {
    if (c.operator_unread_count > 0) consoleApi(ws, "read", { conversation_id: c.id }).catch(() => {});
  }, [ws, c.id, c.operator_unread_count]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [detail.messages.length, c.id]);

  const run = (op: string, body: Record<string, unknown>, after?: () => void) => startBusy(async () => {
    setErr(null);
    try { await consoleApi(ws, op, { conversation_id: c.id, ...body }); after?.(); router.refresh(); } catch (e) { setErr((e as Error).message); }
  });

  const send = () => { const body = text.trim(); if (body) run("send", { body, kind: mode }, () => setText("")); };
  const others = detail.viewers.filter((v) => v !== me);
  let lastDay = "";

  return (
    <section className="qc-conv">
      <header className="qc-conv-head">
        <div className="t">
          <strong>{detail.contact?.label ?? "고객"}</strong>
          <small>{c.status === "open" ? "진행 중" : c.status === "snoozed" ? `보류 (${fmtFull(c.snoozed_until)}까지)` : "종료"}{c.spot ? ` · ${c.spot}` : ""}{others.length ? ` · ${others.map(nameOf).join(", ")} 보는 중` : ""}</small>
        </div>
        <div className="qc-conv-actions">
          <select className="qc-input sm" value={c.assignee_account_id ?? ""} disabled={!perms.assign || busy}
            onChange={(e) => run("assign", { assignee: e.target.value || null })} aria-label="담당자">
            <option value="">담당자 없음</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.email}{m.id === me ? " (나)" : ""}</option>)}
          </select>
          {perms.status && c.status !== "closed" && (
            <details className="qc-menu">
              <summary className="qc-btn ghost sm">보류</summary>
              <div className="qc-menu-pop">
                {SNOOZE.map(([label, h]) => <button key={label} onClick={() => run("status", { status: "snoozed", until: snoozeUntil(h) })}>{label}</button>)}
              </div>
            </details>
          )}
          {perms.status && (c.status === "closed"
            ? <button className="qc-btn ghost sm" disabled={busy} onClick={() => run("status", { status: "open" })}>다시 열기</button>
            : <button className="qc-btn sm" disabled={busy} onClick={() => run("status", { status: "closed" })}>종료</button>)}
        </div>
      </header>

      <div className="qc-thread">
        {!c.has_full_history && <p className="qc-hint">채널톡 무료 플랜에서 본문을 열 수 없던 대화라 마지막 메시지만 옮겨 왔습니다.</p>}
        {detail.messages.map((m) => {
          const day = fmtDay(m.created_at);
          const sep = day !== lastDay;
          lastDay = day;
          const mine = m.sender_type === "operator";
          const note = m.kind === "note";
          return (
            <div key={m.id} className="qc-msg-wrap">
              {sep && <div className="qc-day">{day}</div>}
              {m.sender_type === "system" ? (
                <div className="qc-sys"><span className="lbl">이관 기록</span>{m.body}</div>
              ) : (
                <div className={`qc-msg ${mine ? "op" : "ct"}${note ? " note" : ""}`}>
                  <span className="who">{note ? `내부 메모 · ${nameOf(m.sender_account_id)}` : mine ? nameOf(m.sender_account_id) : detail.contact?.label}</span>
                  <div className="bubble">{m.body}</div>
                  <time title={fmtFull(m.created_at)}>{fmtTime(m.created_at)}</time>
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <footer className={`qc-composer${mode === "note" ? " note" : ""}`}>
        <div className="qc-composer-tabs">
          {perms.reply && <button className={mode === "message" ? "on" : ""} onClick={() => setMode("message")}>답장</button>}
          {perms.note && <button className={mode === "note" ? "on" : ""} onClick={() => setMode("note")}>내부 메모</button>}
          {c.source === "channeltalk" && mode === "message" && <span className="qc-hint inline">채널톡에서 옮겨 온 고객입니다. 답장은 고객 알림 설정에 따라 메일로 전해집니다.</span>}
        </div>
        {perms.reply || perms.note ? (
          <>
            <textarea className="qc-input" rows={3} value={text} maxLength={8000}
              placeholder={mode === "note" ? "팀에게만 보이는 메모 (Enter 로 저장, Shift+Enter 줄바꿈)" : "고객에게 답장 (Enter 로 보내기, Shift+Enter 줄바꿈)"}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
            <div className="qc-composer-foot">
              <span className="qc-err">{err}</span>
              <button className="qc-btn sm" disabled={busy || !text.trim()} onClick={send}>{mode === "note" ? "메모 저장" : "보내기"}</button>
            </div>
          </>
        ) : <p className="qc-hint">답장 권한이 없습니다.</p>}
      </footer>
    </section>
  );
}
