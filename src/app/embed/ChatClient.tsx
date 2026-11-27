"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Msg = { id: string; sender: "contact" | "operator" | "bot" | "system"; body: string; created_at: string };
type State = { contact: { email: string | null; name: string | null }; conversation: { status: string } | null; messages: Msg[] };
type Props = { mode: "widget" | "link"; site?: string | null; conv?: string };

const TOKEN_KEY = "quiry_token";
const GREETING = "안녕하세요, 프루퍼입니다. 문의를 남겨 주시면 확인하는 대로 답변드립니다.";

const store = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (v: string) => { try { localStorage.setItem(TOKEN_KEY, v); } catch { /* 저장소가 막힌 브라우저 */ } },
};

function inBusinessHours(d = new Date()) {
  const k = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  const day = k.getDay(), h = k.getHours();
  return day >= 1 && day <= 5 && h >= 9 && h < 18;
}

const fmt = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString("ko-KR", today ? { hour: "numeric", minute: "2-digit" } : { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
};

const post = (msg: Record<string, unknown>) => { if (window.parent !== window) window.parent.postMessage({ quiry: true, ...msg }, "*"); };

export default function ChatClient({ mode, site, conv }: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState(mode === "link");
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [hp, setHp] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = useRef<{ spot?: string; page_url?: string }>({});
  const pendingUser = useRef<Record<string, unknown> | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const seenOps = useRef(0);

  const query = useCallback(() => (conv ? `conv=${conv}` : token ? `token=${token}` : null), [conv, token]);

  const refresh = useCallback(async () => {
    const q = query();
    if (!q) return;
    const r = await fetch(`/api/v1/messages?${q}`, { cache: "no-store" });
    if (r.status === 401 && mode === "widget") { setToken(null); store.set(""); boot(); return; }
    if (!r.ok) return;
    setState(await r.json());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, mode]);

  async function boot(user?: Record<string, unknown> | null) {
    const r = await fetch("/api/v1/session", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: store.get() || undefined, user: user ?? undefined }),
    });
    if (!r.ok) throw new Error("boot failed");
    const j = (await r.json()) as { token: string };
    store.set(j.token);
    setToken(j.token);
    return j.token;
  }

  // 시작
  useEffect(() => {
    if (mode === "link") { refresh(); return; }
    boot(pendingUser.current).then(() => post({ type: "ready" })).catch(() => post({ type: "error" }));
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (!d || d.quiry !== true) return;
      if (d.type === "open") { meta.current = { spot: d.spot, page_url: d.page_url }; setOpen(true); }
      if (d.type === "closed") setOpen(false);
      if (d.type === "identify" && d.user) boot(d.user).catch(() => {});
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 폴링: 열려 있으면 4초, 닫혀 있으면 대화가 있을 때만 30초
  useEffect(() => {
    if (!query()) return;
    refresh();
    const ms = open ? 4000 : 30000;
    const id = setInterval(() => { if (open || state?.conversation) refresh(); }, ms);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query]);

  // 새 운영자 답장 수를 부모에 알림(런처 배지)
  useEffect(() => {
    const ops = state?.messages.filter((m) => m.sender === "operator").length ?? 0;
    if (open) seenOps.current = ops;
    post({ type: "unread", count: Math.max(0, ops - seenOps.current) });
  }, [state, open]);

  useEffect(() => { bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight }); }, [state?.messages.length, open]);

  const needEmail = !state?.contact.email;

  async function send() {
    if (sending || !text.trim()) return;
    if (needEmail && !email.trim()) { setError("답변 받을 이메일을 입력해 주세요"); return; }
    setSending(true); setError(null);
    try {
      const r = await fetch("/api/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: conv ? undefined : token, conv, body: text, website: hp,
          email: needEmail ? email : undefined, name: needEmail && name ? name : undefined,
          site, spot: meta.current.spot, page_url: meta.current.page_url,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "보내지 못했습니다");
      setState(j); setText("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  const msgs = state?.messages ?? [];
  return (
    <div className="chat">
      <div className="chat-head">
        <div>
          <strong>프루퍼에 문의하기</strong>
          <small>{inBusinessHours() ? "평일 09:00~18:00 운영 중" : "지금은 운영 시간이 아닙니다. 확인하는 대로 메일로 답드립니다"}</small>
        </div>
        {mode === "widget" && (
          <button className="icon-btn" aria-label="닫기" onClick={() => { setOpen(false); post({ type: "close" }); }}>×</button>
        )}
      </div>
      <div className="chat-body" ref={bodyRef}>
        <div className="bubble them">{GREETING}</div>
        {msgs.map((m) => (
          <div key={m.id} className={`bubble ${m.sender === "contact" ? "me" : "them"}`}>
            {m.body}
            <time>{fmt(m.created_at)}</time>
          </div>
        ))}
        {msgs.length > 0 && msgs[msgs.length - 1].sender === "contact" && (
          <p className="notice">문의가 접수되었습니다. 창을 닫으셔도 답변은 {state?.contact.email ?? "이메일"}로 보내드립니다.</p>
        )}
      </div>
      <div className="chat-foot">
        {needEmail && (
          <>
            <div className="row">
              <input className="field" type="email" placeholder="답변 받을 이메일 (필수)" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              <input className="field" placeholder="이름 (선택)" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" style={{ maxWidth: 130 }} />
            </div>
            <p className="consent">보내기를 누르면 답변 안내를 위해 이메일, 이름, 문의 내용, 접속 페이지를 수집하는 데 동의하는 것으로 봅니다.</p>
          </>
        )}
        <input className="hp" tabIndex={-1} aria-hidden="true" value={hp} onChange={(e) => setHp(e.target.value)} name="website" />
        <div className="row">
          <textarea
            className="field" rows={1} placeholder="문의 내용을 입력해 주세요" value={text} maxLength={4000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
            }}
          />
          <button className="btn" onClick={send} disabled={sending || !text.trim()}>{sending ? "보내는 중" : "보내기"}</button>
        </div>
        {error && <p className="err">{error}</p>}
      </div>
    </div>
  );
}
