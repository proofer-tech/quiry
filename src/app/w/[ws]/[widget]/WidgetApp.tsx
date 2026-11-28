"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Theme } from "@/lib/theme";
import type { BusinessHours } from "./page";

type Conv = { id: string; status: string; last_message_at: string; last_message_preview: string | null; last_message_sender: string | null; contact_unread_count: number };
type Msg = { id: string; sender_type: string; body: string; created_at: string; sender_account_id: string | null };
type Identity = { kind: string; value: string; verified_at: string | null; notify: boolean };
type Op = { id: string; name: string | null; avatar_url: string | null };
type View = { name: "home" } | { name: "conv"; id: string | null } | { name: "recover" };
type Props = { ws: string; widget: string; supabaseUrl: string; publishableKey: string; theme: Theme; businessHours: BusinessHours | null };

const toParent = (m: Record<string, unknown>) => { if (window.parent !== window) window.parent.postMessage({ quiry: true, ...m }, "*"); };

function isOpenHours(bh: BusinessHours | null) {
  if (!bh) return true;
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: bh.tz }));
  const hm = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = bh.start.split(":").map(Number), [eh, em] = bh.end.split(":").map(Number);
  return bh.days.includes(now.getDay()) && hm >= sh * 60 + sm && hm < eh * 60 + em;
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
const shortWhen = (iso: string) => {
  const d = new Date(iso), now = new Date();
  return d.toDateString() === now.toDateString() ? timeOf(iso) : d.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });
};

const Icon = {
  close: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>,
  back: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m15 18-6-6 6-6" /></svg>,
  send: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="18" height="18"><path d="m22 2-7 20-4-9-9-4z" /><path d="M22 2 11 13" /></svg>,
  plus: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" width="16" height="16"><path d="M12 5v14M5 12h14" /></svg>,
};

export default function WidgetApp({ ws, widget, supabaseUrl, publishableKey, theme, businessHours }: Props) {
  const sb = useMemo<SupabaseClient>(() => createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: `quiry-${ws}` },
  }), [supabaseUrl, publishableKey, ws]);

  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [contactId, setContactId] = useState<string | null>(null);
  const [identities, setIdentities] = useState<Identity[]>([]);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [view, setView] = useState<View>({ name: "home" });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [ops, setOps] = useState<Op[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const meta = useRef<{ spot?: string; page_url?: string }>({});
  const pendingUser = useRef<Record<string, unknown> | null>(null);
  const tokenRef = useRef<string | null>(null);
  const openConvRef = useRef<((id: string) => void) | null>(null);
  const pendingOpen = useRef<string | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const api = useCallback(async <T,>(op: string, body?: Record<string, unknown>, q = ""): Promise<T> => {
    const r = await fetch(`/api/widget/${op}${q}`, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenRef.current}`, "x-quiry-workspace": ws, "x-quiry-widget": widget },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `http_${r.status}`);
    return j as T;
  }, [ws, widget]);

  const refreshList = useCallback(async () => {
    const r = await api<{ conversations: Conv[] }>("conversations", undefined);
    setConvs(r.conversations);
  }, [api]);

  const loadConv = useCallback(async (id: string) => {
    const r = await api<{ messages: Msg[]; operators: Op[] }>("conversation", undefined, `?id=${id}`);
    setMsgs(r.messages);
    setOps(r.operators);
  }, [api]);

  // 부트: 익명 세션 -> 기기와 고객 -> 실시간 구독
  const boot = useCallback(async () => {
    let { data } = await sb.auth.getSession();
    if (!data.session) {
      const r = await sb.auth.signInAnonymously();
      if (r.error) throw r.error;
      data = { session: r.data.session! };
    }
    tokenRef.current = data.session!.access_token;
    sb.realtime.setAuth(tokenRef.current);
    const r = await api<{ contactId: string; identities: Identity[]; conversations: Conv[] }>("boot", { user: pendingUser.current ?? undefined });
    setContactId(r.contactId);
    setIdentities(r.identities);
    setConvs(r.conversations);
    setReady(true);
    toParent({ type: "ready", hasSession: true, color: theme.color?.primary });
  }, [sb, api]);

  useEffect(() => {
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => {
      if (s?.access_token) { tokenRef.current = s.access_token; sb.realtime.setAuth(s.access_token); }
    });
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (!d || d.quiry !== true) return;
      if (d.type === "open") {
        meta.current = { spot: d.spot, page_url: d.page_url };
        setPanelOpen(true);
        // 알림 링크(quiry_open)로 들어오면 그 대화를 바로 연다. 내 대화가 아니면 서버가 404 를 돌려 홈에 머문다
        if (typeof d.conversation_id === "string" && /^[0-9a-f-]{36}$/.test(d.conversation_id)) openConvRef.current?.(d.conversation_id);
      }
      if (d.type === "closed") setPanelOpen(false);
      if (d.type === "identify" && d.user) { pendingUser.current = d.user; if (tokenRef.current) api("boot", { user: d.user }).then((r) => { const x = r as { contactId: string; identities: Identity[]; conversations: Conv[] }; setContactId(x.contactId); setIdentities(x.identities); setConvs(x.conversations); }).catch(() => {}); }
    };
    window.addEventListener("message", onMsg);
    boot().catch((e) => { setBootError(String(e?.message ?? e)); toParent({ type: "error" }); });
    return () => { window.removeEventListener("message", onMsg); sub.subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 실시간: 내 고객 채널. 이벤트가 오면 목록과 열린 대화를 다시 읽는다
  useEffect(() => {
    if (!contactId) return;
    const ch: RealtimeChannel = sb.channel(`contact:${contactId}`, { config: { private: true } })
      .on("broadcast", { event: "*" }, (m) => {
        refreshList().catch(() => {});
        const p = (m.payload as { payload?: { conversation_id?: string } })?.payload;
        const v = viewRef.current;
        if (v.name === "conv" && v.id && p?.conversation_id === v.id) loadConv(v.id).catch(() => {});
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, contactId, refreshList, loadConv]);

  // 안 읽은 수를 로더 배지로
  const unread = convs.reduce((n, c) => n + (c.contact_unread_count || 0), 0);
  useEffect(() => { toParent({ type: "unread", count: unread }); }, [unread]);

  // 활동 신호: 패널이 열려 있고 탭이 보일 때만 20초마다
  const activeConv = view.name === "conv" ? view.id : null;
  useEffect(() => {
    if (!ready) return;
    const beat = () => api("heartbeat", { conversation_id: activeConv, open: panelOpen && document.visibilityState === "visible" }).catch(() => {});
    beat();
    if (!panelOpen) return;
    const id = setInterval(beat, 20_000);
    document.addEventListener("visibilitychange", beat);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", beat); };
  }, [ready, panelOpen, activeConv, api]);

  // 대화를 보고 있으면 읽음 처리
  useEffect(() => {
    if (!ready || !panelOpen || view.name !== "conv" || !view.id) return;
    const c = convs.find((x) => x.id === view.id);
    if (c && c.contact_unread_count > 0) api("read", { conversation_id: view.id }).then(refreshList).catch(() => {});
  }, [ready, panelOpen, view, convs, api, refreshList]);

  const openConv = (id: string | null) => {
    setMsgs([]); setView({ name: "conv", id });
    if (id) loadConv(id).catch(() => setView({ name: "home" }));
  };
  openConvRef.current = (id: string) => { if (tokenRef.current) openConv(id); else pendingOpen.current = id; };
  useEffect(() => { if (ready && pendingOpen.current) { const id = pendingOpen.current; pendingOpen.current = null; openConv(id); } });
  const close = () => { setPanelOpen(false); toParent({ type: "close" }); };
  const hasIdentity = identities.length > 0;
  const open = isOpenHours(businessHours);

  if (bootError) return <div className="qw"><div className="qw-center">잠시 후 다시 열어 주세요</div></div>;

  return (
    <div className="qw">
      {view.name === "home" && (
        <>
          <div className="qw-head home">
            {theme.logo?.dark ? <img className="logo" src={theme.logo.dark} alt="" /> : null}
            <div className="title"><strong>{theme.name}</strong><small>{open ? "보통 몇 시간 안에 답변드려요" : "지금은 운영 시간이 아니에요. 남겨 주시면 확인하는 대로 답변드려요"}</small></div>
            <button className="qw-icon" aria-label="닫기" onClick={close}>{Icon.close}</button>
          </div>
          <div className="qw-scroll">
            <div className="qw-home-top"><h1>{theme.greeting}</h1><p>언제든 문의를 남겨 주세요.</p></div>
            <div className="qw-cards">
              <div className="qw-card">
                <button className="qw-btn" onClick={() => openConv(null)} disabled={!ready}>{Icon.plus} 새 문의하기</button>
              </div>
              <div className="qw-card">
                <h2>내 문의</h2>
                {!ready && <p className="qw-muted">불러오는 중</p>}
                {ready && convs.length === 0 && <p className="qw-muted">아직 남긴 문의가 없어요.</p>}
                <div className="qw-list">
                  {convs.map((c) => (
                    <button key={c.id} className="qw-item" onClick={() => openConv(c.id)}>
                      <span className="av">{(theme.name ?? "Q").slice(0, 1)}</span>
                      <span className="nm">{c.status === "closed" ? "종료된 문의" : "문의"}</span>
                      <span className="tm">{c.contact_unread_count > 0 ? <span className="qw-badge">{c.contact_unread_count}</span> : shortWhen(c.last_message_at)}</span>
                      <span className="pv">{c.last_message_sender === "operator" ? "" : "나: "}{c.last_message_preview ?? ""}</span>
                    </button>
                  ))}
                </div>
                {ready && !identities.some((i) => i.verified_at) && (
                  <p className="qw-muted" style={{ marginTop: 8 }}>다른 기기에서 남긴 문의가 있나요? <button className="qw-link" onClick={() => setView({ name: "recover" })}>이메일로 불러오기</button></p>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {view.name === "conv" && (
        <Conversation
          key={view.id ?? "new"}
          theme={theme} id={view.id} msgs={msgs} ops={ops} hasIdentity={hasIdentity} identities={identities}
          onBack={() => { setView({ name: "home" }); refreshList().catch(() => {}); }} onClose={close}
          send={async (body) => {
            const r = await api<{ conversation_id: string }>("send", { conversation_id: view.id, body, spot: meta.current.spot, page_url: meta.current.page_url });
            if (!view.id) setView({ name: "conv", id: r.conversation_id });
            await loadConv(r.conversation_id);
            refreshList().catch(() => {});
          }}
          addIdentity={async (kind, value, name) => {
            const r = await api<{ needs_verification: boolean; kind: string; value: string; identities: Identity[] }>("identity", { kind, value, name });
            setIdentities(r.identities);
            return r;
          }}
        />
      )}

      {view.name === "recover" && (
        <Recover
          onBack={() => setView({ name: "home" })} onClose={close}
          start={(value) => api("verify-start", { kind: "email", value })}
          verify={async (value, code) => {
            const r = await api<{ contactId: string; conversations: Conv[]; identities: Identity[] }>("verify", { kind: "email", value, code });
            setContactId(r.contactId); setConvs(r.conversations); setIdentities(r.identities); setView({ name: "home" });
          }}
        />
      )}
    </div>
  );
}

function Conversation(p: {
  theme: Theme; id: string | null; msgs: Msg[]; ops: Op[]; hasIdentity: boolean; identities: Identity[];
  onBack: () => void; onClose: () => void; send: (body: string) => Promise<void>;
  addIdentity: (kind: string, value: string, name?: string) => Promise<{ needs_verification: boolean }>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [p.msgs.length]);
  const opName = (id: string | null) => p.ops.find((o) => o.id === id)?.name ?? p.theme.name;
  const sentAny = p.msgs.some((m) => m.sender_type === "contact");

  async function submit() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setErr(null);
    try { await p.send(body); setText(""); } catch (e) { setErr((e as Error).message === "too_fast" ? "잠시 후 다시 보내 주세요" : "보내지 못했어요. 다시 시도해 주세요"); }
    finally { setBusy(false); }
  }

  let lastDay = "";
  return (
    <>
      <div className="qw-head">
        <button className="qw-icon" aria-label="뒤로" onClick={p.onBack}>{Icon.back}</button>
        <div className="title"><strong>{p.theme.name}</strong></div>
        <button className="qw-icon" aria-label="닫기" onClick={p.onClose}>{Icon.close}</button>
      </div>
      <div className="qw-scroll">
        <div className="qw-thread">
          <div className="qw-msg them"><span className="who">{p.theme.name}</span><div className="qw-bubble">{p.theme.greeting}</div></div>
          {p.msgs.map((m) => {
            const day = dayOf(m.created_at);
            const sep = day !== lastDay ? <div className="qw-day" key={`d-${m.id}`}>{day}</div> : null;
            lastDay = day;
            const me = m.sender_type === "contact";
            return [sep, (
              <div key={m.id} className={`qw-msg ${me ? "me" : "them"}`}>
                {!me && m.sender_type !== "system" && <span className="who">{opName(m.sender_account_id)}</span>}
                <div className="qw-bubble">{m.sender_type === "system" ? "이전 상담 기록" : m.body}</div>
                <time>{timeOf(m.created_at)}</time>
              </div>
            )];
          })}
          {sentAny && !p.hasIdentity && <IdentityCard add={p.addIdentity} />}
          <div ref={endRef} />
        </div>
      </div>
      <div className="qw-composer">
        <textarea className="qw-input" rows={1} placeholder="메시지를 입력하세요" value={text} maxLength={4000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
        <button className="qw-send" aria-label="보내기" disabled={!text.trim() || busy} onClick={submit}>{Icon.send}</button>
      </div>
      {err && <p className="qw-err" style={{ padding: "0 12px 8px" }}>{err}</p>}
    </>
  );
}

function IdentityCard({ add }: { add: (kind: string, value: string, name?: string) => Promise<{ needs_verification: boolean }> }) {
  const [kind, setKind] = useState<"email" | "phone">("email");
  const [value, setValue] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="qw-card qw-note">
      <h2>답변 알림 받을 연락처</h2>
      <p className="qw-muted" style={{ margin: "0 0 8px" }}>창을 닫아도 답변이 오면 알려 드려요.</p>
      <div className="qw-form">
        <div className="qw-seg">
          <button className={kind === "email" ? "on" : ""} onClick={() => setKind("email")}>이메일</button>
          <button className={kind === "phone" ? "on" : ""} onClick={() => setKind("phone")}>휴대폰</button>
        </div>
        <input className="qw-input" type={kind === "email" ? "email" : "tel"} placeholder={kind === "email" ? "name@example.com" : "010-0000-0000"} value={value} onChange={(e) => setValue(e.target.value)} />
        <input className="qw-input" placeholder="이름 (선택)" value={name} onChange={(e) => setName(e.target.value)} />
        <p className="qw-muted" style={{ margin: 0, fontSize: 11.5 }}>답변 알림을 위해 연락처와 이름을 수집합니다.</p>
        <button className="qw-btn" disabled={!value.trim() || busy} onClick={async () => {
          setBusy(true); setErr(null);
          try { await add(kind, value, name || undefined); } catch (e) { setErr((e as Error).message === "invalid_identity" ? "형식을 확인해 주세요" : "저장하지 못했어요"); }
          finally { setBusy(false); }
        }}>저장</button>
        {err && <p className="qw-err">{err}</p>}
      </div>
    </div>
  );
}

function Recover(p: { onBack: () => void; onClose: () => void; start: (v: string) => Promise<unknown>; verify: (v: string, code: string) => Promise<void> }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const msg = (e: unknown) => ({ too_many_codes: "잠시 후 다시 요청해 주세요", code_mismatch: "코드가 맞지 않아요", code_expired: "코드가 만료됐어요. 다시 받아 주세요", too_many_attempts: "시도가 너무 많아요. 코드를 다시 받아 주세요", invalid_identity: "이메일 형식을 확인해 주세요" } as Record<string, string>)[(e as Error).message] ?? "다시 시도해 주세요";
  return (
    <>
      <div className="qw-head">
        <button className="qw-icon" aria-label="뒤로" onClick={p.onBack}>{Icon.back}</button>
        <div className="title"><strong>지난 문의 불러오기</strong></div>
        <button className="qw-icon" aria-label="닫기" onClick={p.onClose}>{Icon.close}</button>
      </div>
      <div className="qw-scroll" style={{ padding: 16 }}>
        <div className="qw-form">
          {step === "email" ? (
            <>
              <p className="qw-muted" style={{ margin: 0 }}>문의할 때 남긴 이메일로 확인 코드를 보내 드려요.</p>
              <input className="qw-input" type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="qw-btn" disabled={!email.trim() || busy} onClick={async () => {
                setBusy(true); setErr(null);
                try { await p.start(email); setStep("code"); } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
              }}>코드 받기</button>
            </>
          ) : (
            <>
              <p className="qw-muted" style={{ margin: 0 }}>{email} 로 보낸 6자리 코드를 입력해 주세요.</p>
              <input className="qw-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              <button className="qw-btn" disabled={code.length !== 6 || busy} onClick={async () => {
                setBusy(true); setErr(null);
                try { await p.verify(email, code); } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
              }}>확인</button>
              <button className="qw-link" onClick={() => { setStep("email"); setCode(""); }}>이메일 다시 입력</button>
            </>
          )}
          {err && <p className="qw-err">{err}</p>}
        </div>
      </div>
    </>
  );
}
