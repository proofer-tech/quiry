"use client";

// 채팅 공통 모듈: 위젯, 고객 앱, 콘솔 받은 문의가 같이 쓰는 동작. 겉모습(클래스)은 화면이 정하고 동작과 시간은 여기서 하나다.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const SLOW_MS = 300; // 이 시간이 지나야 "보내는 중"을 띄운다
export const FAIL_MS = 10_000; // 확정이 이 시간 안에 없으면 보내지 못함
export const TYPING_EVERY_MS = 3000; // 입력 중 신호 간격
export const TYPING_EXPIRE_MS = 6000; // 신호가 이만큼 없으면 끈다
export const STICK_PX = 80; // 맨 아래에서 이 안이면 맨 아래를 보는 것으로 본다

export const newKey = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

// ---- 보내기 줄 ----
export type QItem<P = unknown> = { key: string; text: string; payload: P; at: string; status: "queued" | "sending" | "confirmed" | "failed"; slow: boolean; msgId?: string };
type Server = { id: string; client_key?: string | null };

/**
 * 보내기 줄. enqueue 하면 바로 말풍선(items)이 생기고, 보낸 순서대로 하나씩 send 를 부른다.
 * send 는 {message_id}를 돌려주면 된다. server 목록에 같은 key(없으면 message_id)가 들어오면 그 항목은 사라진다.
 */
export function useSendQueue<P>(send: (it: QItem<P>) => Promise<{ message_id?: string } | void>, server: Server[]) {
  const [items, setItems] = useState<QItem<P>[]>([]);
  const ref = useRef<QItem<P>[]>([]);
  const sendRef = useRef(send); sendRef.current = send;
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const put = useCallback((f: (l: QItem<P>[]) => QItem<P>[]) => { ref.current = f(ref.current); if (alive.current) setItems(ref.current); }, []);
  const patch = useCallback((key: string, v: Partial<QItem<P>>) => put((l) => l.map((i) => (i.key === key ? { ...i, ...v } : i))), [put]);

  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (;;) {
        const it = ref.current.find((i) => i.status === "queued");
        if (!it) break;
        patch(it.key, { status: "sending" });
        const slow = setTimeout(() => patch(it.key, { slow: true }), SLOW_MS);
        let fail: ReturnType<typeof setTimeout> | undefined;
        try {
          const r = await Promise.race([
            sendRef.current(it),
            new Promise<never>((_, rej) => { fail = setTimeout(() => rej(new Error("timeout")), FAIL_MS); }),
          ]);
          patch(it.key, { status: "confirmed", slow: false, msgId: (r as { message_id?: string } | undefined)?.message_id });
        } catch {
          // 순서를 지키려고 뒤에 줄 선 것도 같이 실패로 둔다. 다시 보내기는 그 항목부터 차례로 보낸다
          let hit = false;
          put((l) => l.map((i) => { if (i.key === it.key) hit = true; return hit && i.status !== "confirmed" ? { ...i, status: "failed", slow: false } : i; }));
        } finally { clearTimeout(slow); clearTimeout(fail); }
      }
    } finally { busy.current = false; }
  }, [patch, put]);

  const enqueue = useCallback((text: string, payload: P) => {
    const it: QItem<P> = { key: newKey(), text, payload, at: new Date().toISOString(), status: "queued", slow: false };
    put((l) => [...l, it]);
    void pump();
    return it.key;
  }, [put, pump]);
  // 다시 보내기: 같은 key 로 보내므로 서버가 이미 저장했다면 다시 저장하지 않는다
  const retry = useCallback((key: string) => {
    let hit = false;
    put((l) => l.map((i) => { if (i.key === key) hit = true; return hit && i.status === "failed" ? { ...i, status: "queued" } : i; }));
    void pump();
  }, [put, pump]);

  // 서버 목록에 들어온 항목은 지운다. 같은 key 로 같은 자리에서 바꿔 끼운다
  useEffect(() => {
    if (!ref.current.length) return;
    const keys = new Set(server.map((m) => m.client_key).filter(Boolean)), ids = new Set(server.map((m) => m.id));
    if (ref.current.some((i) => keys.has(i.key) || (i.msgId && ids.has(i.msgId)))) put((l) => l.filter((i) => !(keys.has(i.key) || (i.msgId && ids.has(i.msgId)))));
  }, [server, items, put]);

  /** 서버 메시지의 React key: 우리가 보낸 것은 client key 로 맞춘다(말풍선이 같은 자리에서 바뀐다) */
  const keyFor = (m: Server) => m.client_key ?? ref.current.find((i) => i.msgId === m.id)?.key ?? m.id;
  return { items, enqueue, retry, keyFor };
}

// ---- 입력 중 ----
export type TypingEvent = { conversation_id: string; who: "contact" | "operator"; account_id?: string; on: boolean };

/** 보내는 쪽: 글자를 넣으면 3초에 한 번까지 신호, 비우거나 보내거나 떠나면 바로 끈다. 내용은 보내지 않고 상태만 보낸다 */
export function useTypingSender(post: (on: boolean) => void, enabled = true) {
  const last = useRef(0), sent = useRef(false);
  const postRef = useRef(post); postRef.current = post;
  const stop = useCallback(() => { if (sent.current) { sent.current = false; last.current = 0; postRef.current(false); } }, []);
  const input = useCallback((value: string) => {
    if (!enabled || !value.trim()) return stop();
    const now = Date.now();
    if (now - last.current >= TYPING_EVERY_MS) { last.current = now; sent.current = true; postRef.current(true); }
  }, [enabled, stop]);
  // 내부 메모 탭으로 바꾸거나 창을 떠나면 끈다
  useEffect(() => { if (!enabled) stop(); }, [enabled, stop]);
  useEffect(() => {
    const hide = () => stop();
    window.addEventListener("pagehide", hide);
    return () => { window.removeEventListener("pagehide", hide); stop(); };
  }, [stop]);
  return { input, stop };
}

/** 받는 쪽: 화면이 window 의 "quiry:typing" 으로 넘겨 준 신호를 모은다. 6초 동안 신호가 없으면 끈다 */
export function useTypingPeers(match: (e: TypingEvent) => boolean) {
  const [peers, setPeers] = useState<TypingEvent[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const matchRef = useRef(match); matchRef.current = match;
  useEffect(() => {
    const T = timers.current;
    const drop = (id: string) => { clearTimeout(T.get(id)); T.delete(id); setPeers((l) => l.filter((p) => `${p.who}:${p.account_id ?? ""}:${p.conversation_id}` !== id)); };
    const onEvt = (ev: Event) => {
      const e = (ev as CustomEvent<TypingEvent>).detail;
      if (!e || !matchRef.current(e)) return;
      const id = `${e.who}:${e.account_id ?? ""}:${e.conversation_id}`;
      clearTimeout(T.get(id));
      if (!e.on) return drop(id);
      T.set(id, setTimeout(() => drop(id), TYPING_EXPIRE_MS));
      setPeers((l) => (l.some((p) => `${p.who}:${p.account_id ?? ""}:${p.conversation_id}` === id) ? l : [...l, e]));
    };
    window.addEventListener("quiry:typing", onEvt);
    return () => { window.removeEventListener("quiry:typing", onEvt); T.forEach(clearTimeout); T.clear(); };
  }, []);
  return peers;
}

/** 실시간 채널의 broadcast 를 화면 안 신호로 넘긴다(채널 구독 쪽에서 부른다) */
export const emitTyping = (e: TypingEvent) => window.dispatchEvent(new CustomEvent("quiry:typing", { detail: e }));
/** 채널이 받은 broadcast 가 입력 중 신호면 넘기고 true */
export function takeTyping(m: { event?: string; payload?: unknown }): boolean {
  if (m.event !== "typing") return false;
  const p = (m.payload as { payload?: TypingEvent })?.payload;
  if (p?.conversation_id) emitTyping(p);
  return true;
}

// ---- 맨 아래 붙기 ----
/**
 * 스크롤 영역(ref)을 맨 아래 80px 안이면 따라 내리고, 아니면 읽던 자리를 두고 새 메시지 수만 센다.
 * rows: 화면에 그려진 메시지의 {key, mine}. 내가 보낸 것은 항상 맨 아래로 간다. extra 는 점 말풍선처럼 맨 아래에 붙는 것.
 */
export function useStickToBottom<T extends HTMLElement>(rows: { key: string; mine: boolean }[], extra: unknown = null) {
  const ref = useRef<T>(null);
  const near = useRef(true);
  const seen = useRef<Set<string> | null>(null);
  const [more, setMore] = useState(0);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set()); // 열린 뒤 새로 들어온 상대 메시지(올라오는 모션을 준다)
  const down = useCallback(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; near.current = true; setMore(0); }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = () => { near.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_PX; if (near.current) setMore(0); };
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);
  useLayoutEffect(() => {
    const prev = seen.current;
    seen.current = new Set(rows.map((r) => r.key));
    if (!prev?.size) return down(); // 처음 열면(목록이 늦게 와도 첫 목록) 맨 아래에서 시작
    const add = rows.filter((r) => !prev.has(r.key));
    const theirs = add.filter((r) => !r.mine);
    if (theirs.length) setFresh((f) => new Set([...f, ...theirs.map((r) => r.key)]));
    if (add.some((r) => r.mine) || near.current) return down();
    if (add.length) setMore((n) => n + add.length);
  }, [rows, down]);
  useLayoutEffect(() => { if (near.current && extra) down(); }, [extra, down]);
  return { ref, more, down, fresh };
}

// ---- 컴포넌트 ----
/**
 * 점 세 개 말풍선(상대 쪽, 아바타와 이름). skin 은 화면 스킨의 클래스 묶음이다. 읽어 주는 글은 한 번만(role=status).
 * 위젯: {wrap:"qw-msg in", body:"b", meta:"qw-meta", dots:"qw-typing", name:"strong"} / 콘솔: {wrap:"q-msg in", body:"q-msg-body", meta:"q-msg-meta", dots:"q-typing", name:"b"}
 */
export function TypingBubble({ skin, label, name, avatar }: { skin: { wrap: string; body: string; meta: string; dots: string; name: "b" | "strong" }; label: string; name: string; avatar?: ReactNode }) {
  const N = skin.name;
  return (
    <div className={skin.wrap} role="status">
      <span className="chat-sr">{label}</span>
      {avatar}
      <div className={skin.body} aria-hidden="true">
        <div className={skin.meta}><N>{name}</N></div>
        <div className={skin.dots}><i /><i /><i /></div>
      </div>
    </div>
  );
}

export function NewMessagesPill({ cls, label, onClick, icon }: { cls: string; label: string; onClick: () => void; icon?: ReactNode }) {
  return <button type="button" className={cls} onClick={onClick}>{icon}{label}</button>;
}

// ---- 보낼 수 없을 때 안내 ----
export const SEND_TIP_MS = 2000;
/** 보내기 버튼이 흐려도(aria-disabled) 눌리게 두고, 누르면 입력창에 커서를 옮기고 버튼 위에 이유를 2초 띄운다. */
export function useSendTip() {
  const [tip, setTip] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((msg: string, input?: HTMLElement | null) => {
    input?.focus();
    setTip(msg); clearTimeout(timer.current);
    timer.current = setTimeout(() => setTip(null), SEND_TIP_MS);
  }, []);
  return { tip, show };
}
