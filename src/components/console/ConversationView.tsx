"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { consoleApi } from "./api";
import { Popover } from "./Popover";
import { fmtDay, fmtFull, fmtTime, initial } from "./fmt";
import Icon from "./Icon";

type Member = { id: string; email: string; name: string | null; avatar_url: string | null };
type Msg = { id: string; sender_type: string; sender_account_id: string | null; kind: string; body: string; created_at: string };
type Detail = {
  conversation: { id: string; status: string; assignee_account_id: string | null; snoozed_until: string | null; page_url: string | null; spot: string | null; created_at: string; has_full_history: boolean; source: string; operator_unread_count: number; contact_last_read_at: string | null };
  messages: Msg[];
  contact: { label: string; identities: { kind: string; verified_at: string | null }[] } | null;
  viewers: string[];
  notices?: { sent_at: string; kind: string }[];
};
type Perms = { reply: boolean; note: boolean; assign: boolean; status: boolean };
type Entry = { at: string; msg?: Msg; notice?: { kind: string } };

const SNOOZE = [["1시간", 1], ["3시간", 3], ["내일 오전 9시", -1], ["3일", 72]] as const;
const NOTICE_KIND: Record<string, string> = { email: "이메일", sms: "문자", web_push: "브라우저", webhook: "웹훅" };

function snoozeUntil(h: number) {
  if (h > 0) return new Date(Date.now() + h * 3600_000).toISOString();
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
  const offset = new Date().getTime() - new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" })).getTime();
  return new Date(d.getTime() + offset).toISOString();
}

// 대화 열: 헤더(이름, 확인됨, 담당자, 보류, 종료) / 기록 / 작성창. 고객은 파란 말풍선, 운영자는 회색 말풍선, 내부 메모는 노란 면.
export default function ConversationView({ ws, detail, members, me, perms }: { ws: string; detail: Detail; members: Member[]; me: string; perms: Perms }) {
  const router = useRouter();
  const c = detail.conversation;
  const [mode, setMode] = useState<"message" | "note">(perms.reply ? "message" : "note");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sending, startSend] = useTransition();
  const [acting, startAct] = useTransition();
  const [actKey, setActKey] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const nameOf = (id: string | null) => { const m = members.find((x) => x.id === id); return m?.name ?? m?.email ?? "멤버"; };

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

  // 보내기와 머리 동작은 진행 상태를 따로 가진다. 머리 동작이 보내기 버튼을 건드리지 않게 한다.
  const run = (start: typeof startSend, op: string, body: Record<string, unknown>, after?: () => void) => start(async () => {
    setErr(null);
    try { await consoleApi(ws, op, { conversation_id: c.id, ...body }); after?.(); router.refresh(); } catch (e) { setErr((e as Error).message); }
  });
  const act = (key: string, op: string, body: Record<string, unknown>) => { setActKey(key); run(startAct, op, body); };

  const send = () => { const body = text.trim(); if (body) run(startSend, "send", { body, kind: mode }, () => setText("")); };
  const others = detail.viewers.filter((v) => v !== me);
  const verified = detail.contact?.identities.find((i) => i.verified_at);
  const entries: Entry[] = [
    ...detail.messages.map((m) => ({ at: m.created_at, msg: m })),
    ...(detail.notices ?? []).map((n) => ({ at: n.sent_at, notice: { kind: n.kind } })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const who = detail.contact?.label ?? "고객";
  // 같은 보낸 사람의 일반 메시지가 5분 안에 이어지면 한 묶음이다. 이벤트 줄, 메모, 날짜 구분이 끼면 끊긴다.
  type Item =
    | { t: "sep"; key: string; day: string }
    | { t: "notice"; key: string; at: string; kind: string }
    | { t: "sys"; key: string; msg: Msg }
    | { t: "memo"; key: string; msg: Msg }
    | { t: "group"; key: string; me: boolean; who: string; msgs: Msg[] };
  const items: Item[] = [];
  let lastDay = "";
  entries.forEach((e, i) => {
    const day = fmtDay(e.at);
    if (day !== lastDay) items.push({ t: "sep", key: `d${i}`, day });
    lastDay = day;
    if (e.notice) { items.push({ t: "notice", key: `n${i}`, at: e.at, kind: e.notice.kind }); return; }
    const m = e.msg!;
    if (m.sender_type === "system") { items.push({ t: "sys", key: m.id, msg: m }); return; }
    if (m.kind === "note") { items.push({ t: "memo", key: m.id, msg: m }); return; }
    const me = m.sender_type === "operator";
    const sid = me ? m.sender_account_id ?? "" : "";
    const prev = items[items.length - 1];
    const last = prev?.t === "group" ? prev.msgs[prev.msgs.length - 1] : null;
    if (prev?.t === "group" && last && prev.me === me && prev.who === sid && new Date(m.created_at).getTime() - new Date(last.created_at).getTime() <= 5 * 60_000) prev.msgs.push(m);
    else items.push({ t: "group", key: m.id, me, who: sid, msgs: [m] });
  });

  return (
    <section className="q-conv" aria-label="문의">
      <header className="q-conv-head">
        <h2>{who}</h2>
        {verified && <span className="q-chip success dot">{verified.kind === "email" ? "이메일 확인됨" : "휴대폰 확인됨"}</span>}
        {c.status === "snoozed" && <span className="q-chip dot">보류 · {fmtFull(c.snoozed_until)}까지</span>}
        {c.status === "closed" && <span className="q-chip dot">종료</span>}
        <span className="acts">
          <label className="sr-only" htmlFor={`assignee-${c.id}`}>담당자</label>
          <select id={`assignee-${c.id}`} className="q-input sm" style={{ maxWidth: 160 }} value={c.assignee_account_id ?? ""} disabled={!perms.assign || acting} aria-busy={acting && actKey === "assign"}
            onChange={(e) => act("assign", "assign", { assignee: e.target.value || null })}>
            <option value="">담당자 없음</option>
            {members.map((m) => <option key={m.id} value={m.id}>담당 {m.name ?? m.email}{m.id === me ? " (나)" : ""}</option>)}
          </select>
          {perms.status && c.status !== "closed" && (
            <Popover className="q-menu" summary={<summary className="q-btn outline" aria-busy={acting && actKey === "snooze"}>보류<Icon name="chevronDown" /></summary>}>
              <div className="q-pop">
                {SNOOZE.map(([label, h]) => <button key={label} className="q-pop-item" onClick={() => act("snooze", "status", { status: "snoozed", until: snoozeUntil(h) })}>{label}</button>)}
              </div>
            </Popover>
          )}
          {perms.status && (c.status === "closed"
            ? <button className="q-btn outline" disabled={acting} aria-busy={acting && actKey === "open"} onClick={() => act("open", "status", { status: "open" })}>다시 열기</button>
            : <button className="q-btn outline" disabled={acting} aria-busy={acting && actKey === "closed"} onClick={() => act("closed", "status", { status: "closed" })}>종료</button>)}
        </span>
        {others.length > 0 && <p className="sub">{others.map(nameOf).join(", ")} 님이 보는 중</p>}
      </header>

      <div className="q-thread">
        {!c.has_full_history && <p className="q-note">이전 메시지 없음</p>}
        {items.map((it) => {
          if (it.t === "sep") return <div key={it.key} className="q-marker sep">{it.day}</div>;
          if (it.t === "notice") return <div key={it.key} className="q-marker"><Icon name="mail" />고객에게 {NOTICE_KIND[it.kind] ?? "이메일"} 알림 보냄 · <time dateTime={it.at} title={fmtFull(it.at)}>{fmtTime(it.at)}</time></div>;
          if (it.t === "sys") return <div key={it.key} className="q-sys"><b>이관 기록</b><span>{it.msg.body.trim()}</span></div>;
          if (it.t === "memo") return (
            <section key={it.key} className="q-memo" aria-label="내부 메모">
              <span className="q-memo-head"><Icon name="lock" />내부 메모 · {nameOf(it.msg.sender_account_id)} <time dateTime={it.msg.created_at}>{fmtTime(it.msg.created_at)}</time></span>
              <p>{it.msg.body}</p>
            </section>
          );
          const first = it.msgs[0];
          const op = it.me;
          return (
            <div key={it.key} className={`q-msg${op ? " me" : ""}`}>
              {!op && <span className="q-av sm" aria-hidden="true">{initial(who)}</span>}
              <div className="q-msg-body">
                <div className="q-msg-meta"><b>{op ? nameOf(first.sender_account_id) : who}</b><time dateTime={first.created_at} title={fmtFull(first.created_at)}>{fmtTime(first.created_at)}</time></div>
                <div className="q-bubbles">
                  {it.msgs.map((m) => <div key={m.id} className="q-bubble" title={fmtFull(m.created_at)}>{m.body}</div>)}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className="q-compose-wrap">
        {perms.reply || perms.note ? (
          <div className={`q-compose${mode === "note" ? " note" : ""}`}>
            <div className="q-tabs" role="tablist" aria-label="작성 대상">
              {perms.reply && <button type="button" role="tab" className="q-tab" aria-selected={mode === "message"} onClick={() => setMode("message")}>고객에게 답장</button>}
              {perms.note && <button type="button" role="tab" className="q-tab" aria-selected={mode === "note"} onClick={() => setMode("note")}>내부 메모</button>}
            </div>
            <label className="sr-only" htmlFor={`compose-${c.id}`}>{mode === "note" ? "내부 메모" : "답장"}</label>
            <textarea id={`compose-${c.id}`} rows={2} value={text} maxLength={8000}
              placeholder={mode === "note" ? "팀에게만 보이는 메모" : `${who} 님에게 답장`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
                else if (e.key === "Escape") e.currentTarget.blur();
                else if (e.key === "Tab" && !e.shiftKey && perms.reply && perms.note) { e.preventDefault(); setMode(mode === "note" ? "message" : "note"); }
              }} />
            <div className="q-compose-foot">
              {err
                ? <span className="q-err" role="alert"><Icon name="alert" />{err}</span>
                : <span className="hint"><kbd className="q-kbd">Enter</kbd> 보내기 · <kbd className="q-kbd">Shift</kbd>+<kbd className="q-kbd">Enter</kbd> 줄바꿈{perms.reply && perms.note && <> · <kbd className="q-kbd">Tab</kbd> 답장/메모 바꾸기</>}</span>}
              <button className="q-btn" disabled={sending || !text.trim()} aria-busy={sending} onClick={send}>{sending ? "보내는 중" : mode === "note" ? "메모 저장" : "보내기"}</button>
            </div>
          </div>
        ) : <p className="q-note">답장 권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.</p>}
      </div>
    </section>
  );
}
