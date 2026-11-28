"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { INTL_LOCALE } from "@/lib/i18n";
import { mergeTheme, themeCss, type Theme } from "@/lib/theme";
import { sanitizeTheme } from "@/lib/settings/theme-validate";
import type { BusinessHours } from "./page";

type Conv = {
  id: string; status: string; last_message_at: string; last_message_preview: string | null; last_message_sender: string | null;
  contact_unread_count: number; first_message?: string | null; last_operator_name?: string | null; last_operator_avatar?: string | null; last_operator_bg?: string | null; last_operator_letter?: string | null;
};
type Msg = { id: string; sender_type: string; body: string; created_at: string; sender_account_id: string | null };
type Local = { key: string; body: string; state: "sending" | "failed" };
type Identity = { kind: string; value: string; verified_at: string | null; notify: boolean };
type Op = { id: string; name: string | null; avatar_url: string | null; avatar_bg?: string | null; avatar_letter?: string | null };
type View = { name: "home" } | { name: "list" } | { name: "conv"; id: string | null } | { name: "recover"; value?: string } | { name: "contact" };
type Props = { ws: string; widget: string; supabaseUrl: string; publishableKey: string; theme: Theme; businessHours: BusinessHours | null; preview?: boolean };

// 미리보기(?preview=1) 전용 예시 데이터. 화면 안에서만 쓰고 서버로 보내지 않는다.
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const SAMPLE = {
  convs: [
    { id: "p-1", status: "open", last_message_at: ago(12), last_message_preview: "자료 확인했습니다. 내일 오전까지 일정안을 정리해서 이 대화로 다시 보내 드릴게요.", last_message_sender: "operator", contact_unread_count: 1, first_message: "다음 달 조직 진단 일정 문의", last_operator_name: "이지원" },
    { id: "p-2", status: "closed", last_message_at: ago(60 * 30), last_message_preview: "보내 주신 견적서 2안으로 진행하겠습니다.", last_message_sender: "contact", contact_unread_count: 0, first_message: "견적서 2안으로 진행 요청", last_operator_name: "이지원" },
  ] as Conv[],
  identities: [{ kind: "email", value: "seoyeon@example.com", verified_at: ago(60), notify: true }] as Identity[],
  ops: [{ id: "p-op", name: "이지원", avatar_url: "/avatars/otter.webp", avatar_bg: "#C7E6F8" }] as Op[],
  msgs: [
    { id: "p-m1", sender_type: "contact", body: "안녕하세요. 다음 달 조직 진단을 받고 싶은데 12월 둘째 주에 시작할 수 있을까요?", created_at: ago(34), sender_account_id: null },
    { id: "p-m2", sender_type: "operator", body: "자료 확인했습니다. 내일 오전까지 일정안을 정리해서 이 대화로 다시 보내 드릴게요.", created_at: ago(12), sender_account_id: "p-op" },
  ] as Msg[],
};

// 위젯을 띄운 사이트 주소(파비콘 저장용). 부모 페이지의 referrer 정책상 보통 origin 까지만 온다
const hostPage = () => { try { return location.ancestorOrigins?.[0] || document.referrer || undefined; } catch { return undefined; } };
const toParent = (m: Record<string, unknown>) => { if (window.parent !== window) window.parent.postMessage({ quiry: true, ...m }, "*"); };

// 운영 상태: 워크스페이스 설정의 운영 시간만 쓴다(응답 시간 같은 추정치는 보여 주지 않는다)
function isOpenHours(bh: BusinessHours | null) {
  if (!bh) return null;
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: bh.tz }));
  const hm = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = bh.start.split(":").map(Number), [eh, em] = bh.end.split(":").map(Number);
  return bh.days.includes(now.getDay()) && hm >= sh * 60 + sm && hm < eh * 60 + em;
}
const DAY = ["일", "월", "화", "수", "목", "금", "토"];
function hoursLabel(bh: BusinessHours) {
  const d = [...bh.days].sort();
  const days = d.length === 7 ? "매일" : d.join() === "1,2,3,4,5" ? "평일" : d.map((x) => DAY[x]).join(" ");
  return `${days} ${bh.start}-${bh.end}`;
}
// ponytail: 위젯 언어 연결은 3/4 티켓. 그때 locale 을 props 로 받아 INTL_LOCALE[locale] 로 바꾼다
const IL = INTL_LOCALE.ko;
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(IL, { hour: "numeric", minute: "2-digit" });
const fullOf = (iso: string) => new Date(iso).toLocaleString(IL, { dateStyle: "medium", timeStyle: "short" });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString(IL, { month: "long", day: "numeric", weekday: "long" });
const shortWhen = (iso: string) => {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return timeOf(iso);
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "어제";
  return d.toLocaleDateString(IL, { month: "numeric", day: "numeric" });
};
function mask(kind: string, v: string) {
  if (kind === "email") { const [u, d] = v.split("@"); return `${u.slice(0, 2)}***@${d ?? ""}`; }
  return v.length > 4 ? `${v.slice(0, -4).replace(/\d/g, "*")}${v.slice(-4)}` : v;
}
const initial = (s: string | null | undefined) => (s ?? "?").trim().slice(0, 1) || "?";

const svg = (d: ReactNode, w = 1.75) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const Icon = {
  close: svg(<path d="M18 6 6 18M6 6l12 12" />),
  back: svg(<path d="m15 18-6-6 6-6" />),
  next: svg(<path d="m9 18 6-6-6-6" />),
  up: svg(<path d="M12 19V5M5 12l7-7 7 7" />),
  plus: svg(<path d="M12 5v14M5 12h14" />),
  home: svg(<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />),
  chat: svg(<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />),
  mail: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>),
  phone: svg(<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />),
  check: svg(<path d="M20 6 9 17l-5-5" />, 2.25),
  alert: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></>),
};

export default function WidgetApp({ ws, widget, supabaseUrl, publishableKey, theme: baseTheme, businessHours, preview = false }: Props) {
  const [theme, setTheme] = useState<Theme>(baseTheme);
  const sb = useMemo<SupabaseClient>(() => createClient(supabaseUrl, publishableKey, {
    // 미리보기는 세션을 읽지도 갱신하지도 않는다(네트워크 0)
    auth: { persistSession: !preview, autoRefreshToken: !preview, storageKey: `quiry-${ws}` },
  }), [supabaseUrl, publishableKey, ws, preview]);

  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [contactId, setContactId] = useState<string | null>(null);
  const [identities, setIdentities] = useState<Identity[]>([]);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [view, setView] = useState<View>({ name: "home" });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [convLoading, setConvLoading] = useState(false);
  const [ops, setOps] = useState<Op[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const meta = useRef<{ spot?: string; page_url?: string }>({});
  const pendingUser = useRef<Record<string, unknown> | null>(null);
  const tokenRef = useRef<string | null>(null);
  const openConvRef = useRef<((id: string, key?: string) => void) | null>(null);
  const afterVerify = useRef<string | null>(null);
  const pendingOpen = useRef<{ id: string; key?: string } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const api = useCallback(async <T,>(op: string, body?: Record<string, unknown>, q = ""): Promise<T> => {
    if (preview) {
      if (op === "conversations") return { conversations: SAMPLE.convs } as T;
      if (op === "conversation") return { messages: q.includes("p-1") ? SAMPLE.msgs : SAMPLE.msgs.slice(0, 1), operators: SAMPLE.ops } as T;
      throw new Error("preview");
    }
    const r = await fetch(`/api/widget/${op}${q}`, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenRef.current}`, "x-quiry-workspace": ws, "x-quiry-widget": widget },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `http_${r.status}`);
    return j as T;
  }, [ws, widget, preview]);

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
    const r = await api<{ contactId: string; identities: Identity[]; conversations: Conv[] }>("boot", { user: pendingUser.current ?? undefined, host: hostPage() });
    setContactId(r.contactId);
    setIdentities(r.identities);
    setConvs(r.conversations);
    setReady(true);
    toParent({ type: "ready", hasSession: true, color: theme.color?.primary, logo: theme.logo?.light ?? null, launcher: theme.launcher });
  }, [sb, api, theme.color?.primary, theme.launcher]);

  useEffect(() => {
    if (preview) {
      setConvs(SAMPLE.convs); setIdentities(SAMPLE.identities); setReady(true); setPanelOpen(true);
      // 콘솔 테마 편집기(같은 출처)가 보내는 편집 중 테마. 검증을 거쳐 기본 테마 위에 덮는다
      const onTheme = (e: MessageEvent) => {
        const d = e.data;
        if (e.origin !== location.origin || !d || d.quiry !== true || d.type !== "preview-theme") return;
        const next = mergeTheme(baseTheme, sanitizeTheme(d.theme).theme);
        const el = document.getElementById("qw-theme");
        if (el) el.textContent = themeCss(next);
        setTheme(next);
      };
      window.addEventListener("message", onTheme);
      toParent({ type: "ready", hasSession: false, color: baseTheme.color?.primary, logo: baseTheme.logo?.light ?? null });
      return () => window.removeEventListener("message", onTheme);
    }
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
        if (typeof d.conversation_id === "string" && /^[0-9a-f-]{36}$/.test(d.conversation_id)) openConvRef.current?.(d.conversation_id, typeof d.key === "string" ? d.key : undefined);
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
  useEffect(() => { if (!preview) toParent({ type: "unread", count: unread }); }, [unread, preview]);

  // 활동 신호: 패널이 열려 있고 탭이 보일 때만 20초마다
  const activeConv = view.name === "conv" ? view.id : null;
  useEffect(() => {
    if (!ready || preview) return;
    const beat = () => api("heartbeat", { conversation_id: activeConv, open: panelOpen && document.visibilityState === "visible" }).catch(() => {});
    beat();
    if (!panelOpen) return;
    const id = setInterval(beat, 20_000);
    document.addEventListener("visibilitychange", beat);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", beat); };
  }, [ready, panelOpen, activeConv, api]);

  // 대화를 보고 있으면 읽음 처리
  useEffect(() => {
    if (!ready || preview || !panelOpen || view.name !== "conv" || !view.id) return;
    const c = convs.find((x) => x.id === view.id);
    if (c && c.contact_unread_count > 0) api("read", { conversation_id: view.id }).then(refreshList).catch(() => {});
  }, [ready, panelOpen, view, convs, api, refreshList]);

  const openConv = (id: string | null) => {
    setMsgs([]); setOps([]); setView({ name: "conv", id });
    if (id) { setConvLoading(true); loadConv(id).catch(() => setView({ name: "home" })).finally(() => setConvLoading(false)); }
  };
  // 열쇠(quiry_key)가 있으면 서버가 확인한다: 맞으면 이 기기를 그 연락처에 붙여 열고, 만료면 이메일을 채운 확인 화면으로, 틀리면 홈에 머문다
  const openLinked = (id: string, key?: string) => {
    if (!key) return openConv(id);
    api<{ status: string; value?: string; kind?: string; contactId?: string; conversations?: Conv[]; identities?: Identity[] }>("open-link", { conversation_id: id, key })
      .then((r) => {
        if (r.status === "opened") { setContactId(r.contactId!); setConvs(r.conversations!); setIdentities(r.identities!); openConv(id); }
        else if (r.status === "expired") { afterVerify.current = id; setView({ name: "recover", value: r.kind === "email" ? r.value : undefined }); }
      }).catch(() => {});
  };
  openConvRef.current = (id: string, key?: string) => { if (tokenRef.current) openLinked(id, key); else pendingOpen.current = { id, key }; };
  useEffect(() => { if (ready && pendingOpen.current) { const p = pendingOpen.current; pendingOpen.current = null; openLinked(p.id, p.key); } });
  const close = () => { if (preview) return; setPanelOpen(false); toParent({ type: "close" }); };
  const goHome = () => { setView({ name: "home" }); refreshList().catch(() => {}); };

  const open = isOpenHours(businessHours);
  const status = businessHours ? (
    <span className="qw-status"><span className={`qw-dot${open ? " on" : ""}`} />{open ? "운영 중" : "운영 시간 외"} · <span className="num">{hoursLabel(businessHours)}</span></span>
  ) : null;
  const ongoing = convs.filter((c) => c.status !== "closed");
  const closed = convs.filter((c) => c.status === "closed");
  const contact = identities.find((i) => i.kind === "email") ?? identities[0] ?? null;

  if (bootError) return (
    <div className="qw plain">
      <div className="qw-center">
        <span>화면을 불러오지 못했어요.</span>
        <button className="qw-btn sm" onClick={() => location.reload()}>다시 불러오기</button>
      </div>
    </div>
  );

  const addIdentity = async (kind: string, value: string) => {
    const r = await api<{ needs_verification: boolean; kind: string; value: string; identities: Identity[] }>("identity", { kind, value });
    setIdentities(r.identities);
    return r;
  };

  // 테마 편집기 미리보기: 고칠 수 있는 자리에 마우스를 올리면 편집기에 알려 팝오버를 띄운다
  useEffect(() => {
    if (!preview) return;
    let cur: HTMLElement | null = null;
    const send = (type: string, el: HTMLElement | null) => {
      const r = el?.getBoundingClientRect();
      toParent({ type, target: el?.dataset.edit ?? null, rect: r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null });
    };
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-edit]");
      if (el === cur) return;
      cur = el;
      send(el ? "edit-hover" : "edit-leave", el);
    };
    const leave = () => { if (cur) { cur = null; send("edit-leave", null); } };
    const click = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-edit]");
      if (!el) return;
      e.preventDefault(); e.stopPropagation();
      send("edit-pin", el);
    };
    document.addEventListener("mouseover", over);
    document.documentElement.addEventListener("mouseleave", leave);
    document.addEventListener("click", click, true);
    return () => { document.removeEventListener("mouseover", over); document.documentElement.removeEventListener("mouseleave", leave); document.removeEventListener("click", click, true); };
  }, [preview]);

  const tabs = view.name === "home" || view.name === "list";
  return (
    <div className={`qw${view.name === "conv" || view.name === "recover" || view.name === "contact" ? " plain" : ""}`}>
      {view.name === "home" && (
        <>
          <header className="qw-top">
            <div className="qw-brand" data-edit={preview ? "brand" : undefined}>
              <span className="qw-logo">{theme.logo?.light ? <img src={theme.logo.light} alt="" /> : initial(theme.name).toLowerCase()}</span>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <strong>{theme.name}</strong>
                {status}
              </div>
            </div>
            <button className="qw-icon" aria-label="위젯 닫기" onClick={close}>{Icon.close}</button>
          </header>
          <main className="qw-main">
            {!ready && <HomeSkeleton />}
            {ready && ongoing[0] && (
              <section className="qw-card">
                <h2>진행 중인 문의</h2>
                <ConvRow c={ongoing[0]} theme={theme} home onOpen={() => openConv(ongoing[0].id)} />
                <div className="qw-sep" style={{ margin: "2px 12px" }} />
                <button className="qw-row more" onClick={() => setView({ name: "list" })}>
                  <span>내 문의 전체 <span className="num">{convs.length}건</span></span>{Icon.next}
                </button>
              </section>
            )}
            <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button className="qw-btn block" data-edit={preview ? "color" : undefined} onClick={() => openConv(null)} disabled={!ready}>새 문의하기</button>
            </section>
            {ready && contact && (
              <section className="qw-card">
                <h2>알림 받을 연락처</h2>
                <div className="qw-contact">
                  <span className="ic">{contact.kind === "email" ? Icon.mail : Icon.phone}</span>
                  <span className="v">
                    <span className="num">{mask(contact.kind, contact.value)}</span>
                    {contact.verified_at ? <span className="qw-ok"><span className="qw-dot on" aria-hidden="true" />확인됨</span> : <span className="qw-pending"><span className="qw-dot" aria-hidden="true" />확인 전</span>}
                  </span>
                  {contact.kind === "email" && !contact.verified_at
                    ? <button className="qw-ghost" onClick={() => setView({ name: "recover", value: contact.value })}>확인하기</button>
                    : <button className="qw-ghost" onClick={() => setView({ name: "contact" })}>변경</button>}
                </div>
              </section>
            )}
            {ready && !convs.length && (
              <div className="qw-empty">
                <button className="qw-link" onClick={() => setView({ name: "recover" })}>다른 기기에서 남긴 문의 불러오기</button>
              </div>
            )}
          </main>
        </>
      )}

      {view.name === "list" && (
        <ListView preview={preview} convs={convs} ongoing={ongoing} closed={closed} theme={theme} ready={ready}
          canRecover={preview || !identities.some((i) => i.verified_at)}
          onOpen={openConv} onRecover={() => setView({ name: "recover" })} />
      )}

      {tabs && (
        <nav className="qw-nav" aria-label="위젯 메뉴">
          <button aria-current={view.name === "home" ? "page" : undefined} onClick={goHome}><span className="ic">{Icon.home}</span>홈</button>
          <button aria-current={view.name === "list" ? "page" : undefined} onClick={() => { setView({ name: "list" }); refreshList().catch(() => {}); }}>
            <span className="ic">{Icon.chat}{unread > 0 && <span className="qw-dot new" />}</span>내 문의{unread > 0 && <span className="sr">, 새 답변 {unread}개</span>}
          </button>
        </nav>
      )}

      {view.name === "conv" && (
        <Conversation
          key={view.id ?? "new"}
          theme={theme} id={view.id} loading={convLoading} msgs={msgs} ops={ops} identities={identities} status={status} preview={preview}
          onBack={() => { setView(ongoing.length > 1 || closed.length ? { name: "list" } : { name: "home" }); refreshList().catch(() => {}); }} onClose={close}
          send={async (body) => {
            const r = await api<{ conversation_id: string }>("send", { conversation_id: view.id, body, spot: meta.current.spot, page_url: meta.current.page_url });
            if (!view.id) setView({ name: "conv", id: r.conversation_id });
            await loadConv(r.conversation_id);
            refreshList().catch(() => {});
          }}
          addIdentity={addIdentity}
        />
      )}

      {view.name === "recover" && (
        <Recover
          preview={preview}
          initial={view.value}
          onBack={goHome} onClose={close}
          start={(value) => api("verify-start", { kind: "email", value })}
          verify={async (value, code) => {
            const r = await api<{ contactId: string; conversations: Conv[]; identities: Identity[] }>("verify", { kind: "email", value, code });
            setContactId(r.contactId); setConvs(r.conversations); setIdentities(r.identities);
            const next = afterVerify.current; afterVerify.current = null;
            if (next) openConv(next); else setView({ name: "home" });
          }}
        />
      )}

      {view.name === "contact" && (
        <ContactEdit preview={preview} current={contact} onBack={goHome} onClose={close}
          save={async (value) => { await addIdentity("email", value); setView({ name: "home" }); }} />
      )}
    </div>
  );
}

function ConvRow({ c, theme, home, onOpen }: { c: Conv; theme: Theme; home?: boolean; onOpen: () => void }) {
  const fresh = c.contact_unread_count > 0;
  const op = c.last_operator_name ?? theme.name ?? "";
  if (home) {
    const fromOp = c.last_message_sender === "operator";
    return (
      <button className="qw-row" onClick={onOpen}>
        <span className="qw-av" aria-hidden="true" style={fromOp && c.last_operator_avatar && c.last_operator_bg ? { background: c.last_operator_bg } : undefined}>{fromOp && c.last_operator_avatar ? <img src={c.last_operator_avatar} alt="" /> : initial(fromOp ? (c.last_operator_letter ?? op) : theme.name)}</span>
        <span className="body">
          <span className="head"><span className="name">{fromOp ? op : "내가 보낸 문의"}</span><span className="when">{shortWhen(c.last_message_at)}</span></span>
          <span className="pv">{c.last_message_preview ?? c.first_message ?? ""}</span>
        </span>
        {fresh && <span className="qw-dot new" style={{ alignSelf: "center" }} aria-label="읽지 않은 답변" />}
      </button>
    );
  }
  return (
    <button className="qw-row list" onClick={onOpen}>
      <span className="body">
        <span className="head split"><span className="name">{c.first_message ?? "문의"}</span><span className="when">{shortWhen(c.last_message_at)}</span></span>
        <span className={`pv${fresh ? "" : " sub"}`}>{c.last_message_preview ?? ""}</span>
        {c.status === "closed"
          ? <span className="state">종료</span>
          : fresh
            ? <span className="state new"><span className="qw-dot new" />{op ? `${op} 님의 새 답변` : "새 답변"}</span>
            : <span className="state">{c.last_message_sender === "operator" ? "답변 받음" : "답변 대기"}</span>}
      </span>
    </button>
  );
}

function ListView(p: { preview?: boolean; convs: Conv[]; ongoing: Conv[]; closed: Conv[]; theme: Theme; ready: boolean; canRecover: boolean; onOpen: (id: string | null) => void; onRecover: () => void }) {
  const [tab, setTab] = useState<"ongoing" | "closed">("ongoing");
  const rows = tab === "ongoing" ? p.ongoing : p.closed;
  return (
    <>
      <header className="qw-top" style={{ paddingBottom: 16 }}>
        <h1 className="qw-title">내 문의</h1>
        <button className="qw-btn sm" onClick={() => p.onOpen(null)} disabled={!p.ready}>{Icon.plus}새 문의</button>
      </header>
      <main className="qw-main">
        <div className="qw-tabs" role="tablist" aria-label="문의 상태">
          <button role="tab" aria-selected={tab === "ongoing"} onClick={() => setTab("ongoing")}>진행 중 {p.ongoing.length}</button>
          <button role="tab" aria-selected={tab === "closed"} onClick={() => setTab("closed")}>종료 {p.closed.length}</button>
        </div>
        {!p.ready && <RowsSkeleton n={3} />}
        {p.ready && rows.length > 0 && (
          <section className="qw-card" style={{ display: "flex", flexDirection: "column" }}>
            {rows.map((c, i) => (
              <div key={c.id}>
                {i > 0 && <div className="qw-sep" />}
                <ConvRow c={c} theme={p.theme} onOpen={() => p.onOpen(c.id)} />
              </div>
            ))}
          </section>
        )}
        {p.ready && rows.length === 0 && (
          <p className="qw-help" style={{ padding: "24px 8px 8px" }}>{tab === "ongoing" ? "진행 중인 문의가 없어요." : "종료된 문의가 없어요."}</p>
        )}
        {p.ready && p.canRecover && (
          <div className="qw-empty">
            <button className="qw-link" onClick={p.onRecover}>다른 기기에서 남긴 문의 불러오기</button>
          </div>
        )}
      </main>
    </>
  );
}

function Bar({ title, sub, onBack, onClose, preview, back = "뒤로" }: { title: string; sub?: ReactNode; onBack: () => void; onClose: () => void; preview?: boolean; back?: string }) {
  return (
    <header className="qw-bar">
      <button className="qw-icon" aria-label={back} onClick={onBack}>{Icon.back}</button>
      <div className="t"><strong>{title}</strong>{sub}</div>
      <button className="qw-icon" aria-label="위젯 닫기" onClick={onClose}>{Icon.close}</button>
    </header>
  );
}

function Conversation(p: {
  theme: Theme; id: string | null; loading?: boolean; msgs: Msg[]; ops: Op[]; identities: Identity[]; status: ReactNode; preview?: boolean;
  onBack: () => void; onClose: () => void; send: (body: string) => Promise<void>;
  addIdentity: (kind: string, value: string) => Promise<{ needs_verification: boolean }>;
}) {
  const [text, setText] = useState("");
  const [local, setLocal] = useState<Local[]>([]);
  const [skipNotify, setSkipNotify] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [p.msgs.length, local.length]);
  const op = (id: string | null) => p.ops.find((o) => o.id === id);
  const busy = local.some((l) => l.state === "sending");

  async function deliver(body: string, key: string) {
    setLocal((ls) => [...ls.filter((l) => l.key !== key), { key, body, state: "sending" }]);
    try {
      await p.send(body);
      setLocal((ls) => ls.filter((l) => l.key !== key));
    } catch {
      setLocal((ls) => ls.map((l) => (l.key === key ? { ...l, state: "failed" } : l)));
    }
  }
  function submit() {
    const body = text.trim();
    if (!body || busy) return;
    setText("");
    deliver(body, `l-${Date.now()}`);
  }

  // 같은 보낸 사람의 메시지가 5분 안에 이어지면 한 묶음이다. 날짜 구분과 이전 문의 기록이 끼면 끊긴다.
  let lastDay = "";
  const rows: ReactNode[] = [];
  const firstContact = p.msgs.find((x) => x.sender_type === "contact");
  let grp: { me: boolean; sid: string | null; msgs: Msg[] } | null = null;
  const flush = () => {
    if (!grp) return;
    const g = grp, first = g.msgs[0];
    grp = null;
    const o = op(g.sid);
    const name = o?.name ?? p.theme.name ?? "";
    rows.push(
      <div key={first.id} className={`qw-msg${g.me ? " me" : ""}`}>
        {!g.me && <span className="qw-av" aria-hidden="true" style={o?.avatar_url && o.avatar_bg ? { background: o.avatar_bg } : undefined}>{o?.avatar_url ? <img src={o.avatar_url} alt="" /> : initial(o?.avatar_letter ?? name)}</span>}
        <div className="b">
          <div className="qw-meta">{!g.me && <strong>{name}</strong>}<time dateTime={first.created_at} title={fullOf(first.created_at)}>{timeOf(first.created_at)}</time></div>
          <div className="qw-bubbles">
            {g.msgs.map((m) => <div key={m.id} className="qw-bubble" title={fullOf(m.created_at)}>{m.body}</div>)}
          </div>
        </div>
      </div>,
    );
    if (g.me && g.msgs.includes(firstContact!) && !p.identities.length && !skipNotify) {
      rows.push(<NotifyCard key="notify" add={p.addIdentity} onSkip={() => setSkipNotify(true)} />);
    }
  };
  for (const m of p.msgs) {
    const day = dayOf(m.created_at);
    if (day !== lastDay) { flush(); rows.push(<div className="qw-marker" key={`d-${m.id}`}>{day}</div>); lastDay = day; }
    if (m.sender_type === "system") {
      flush();
      rows.push(<div className="qw-marker note" key={m.id}>이전 문의 기록 · <span className="num">{timeOf(m.created_at)}</span></div>);
      continue;
    }
    const me = m.sender_type === "contact";
    const sid = me ? null : m.sender_account_id;
    const cur = grp as { me: boolean; sid: string | null; msgs: Msg[] } | null;
    const last = cur?.msgs[cur.msgs.length - 1];
    if (cur && last && cur.me === me && cur.sid === sid && new Date(m.created_at).getTime() - new Date(last.created_at).getTime() <= 5 * 60_000) cur.msgs.push(m);
    else { flush(); grp = { me, sid, msgs: [m] }; }
  }
  flush();

  return (
    <>
      <Bar back="내 문의로 돌아가기" title={p.theme.name ?? ""} sub={p.status} onBack={p.onBack} onClose={p.onClose} preview={p.preview} />
      <div className="qw-thread" aria-live="polite">
        {p.loading && !p.msgs.length && <ThreadSkeleton />}
        {!p.id && !p.msgs.length && !local.length && (
          <div className="qw-intro"><strong>{p.theme.name}에 문의하기</strong>{p.theme.greeting}</div>
        )}
        {rows}
        {local.map((l) => (
          <div key={l.key} className={`qw-msg me ${l.state}`}>
            <div className="b">
              <div className="qw-bubbles"><div className="qw-bubble">{l.body}</div></div>
              {l.state === "sending"
                ? <div className="qw-meta">보내는 중</div>
                : <div className="qw-fail" role="alert"><span style={{ width: 14, height: 14, display: "inline-flex" }}>{Icon.alert}</span>보내지 못했어요<button onClick={() => deliver(l.body, l.key)}>다시 보내기</button></div>}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <div className="qw-foot">
        <div className="qw-compose">
          <label style={{ flex: 1, display: "flex" }}>
            <span className="sr">메시지</span>
            <textarea rows={1} placeholder={p.preview ? "미리보기에서는 보낼 수 없어요" : "메시지 입력"} value={text} maxLength={4000} disabled={p.preview || (p.loading && !p.msgs.length)}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          </label>
          <button className="qw-send" aria-label="보내기" disabled={!text.trim() || busy} aria-busy={busy || undefined} onClick={submit}>{Icon.up}</button>
        </div>
      </div>
    </>
  );
}

function NotifyCard({ add, onSkip }: { add: (kind: string, value: string) => Promise<{ needs_verification: boolean }>; onSkip: () => void }) {
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setErr(null);
    try { await add("email", value); } catch (e) { setErr((e as Error).message === "invalid_identity" ? "이메일 형식을 확인해 주세요." : "저장하지 못했어요. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }
  return (
    <section className="qw-notify" aria-labelledby="qw-notify-t">
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <h2 id="qw-notify-t">답변이 오면 알려 드릴까요?</h2>
        <p>창을 닫아도 이메일로 알려 드려요.</p>
      </div>
      <label className="qw-group" aria-invalid={err ? true : undefined}>
        <span className="sr">이메일</span>
        <input type="email" placeholder="name@company.com" value={value} onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && value.trim() && !busy) save(); }} />
        <button className="qw-btn sm" disabled={!value.trim() || busy} aria-busy={busy || undefined} onClick={save}>알림 받기</button>
      </label>
      {err && <p className="qw-err" role="alert">{err}</p>}
      <button className="qw-link sub" style={{ alignSelf: "flex-start" }} onClick={onSkip}>다음에 할게요</button>
    </section>
  );
}

const ERR: Record<string, string> = {
  too_many_codes: "코드를 더 받을 수 없어요. 잠시 후 다시 받아 주세요.",
  code_mismatch: "코드가 맞지 않아요. 다시 입력해 주세요.",
  code_expired: "코드가 만료됐어요. 다시 받아 주세요.",
  too_many_attempts: "입력 횟수를 넘었어요. 코드를 다시 받아 주세요.",
  invalid_identity: "이메일 형식을 확인해 주세요.",
  preview: "미리보기에서는 쓸 수 없어요.",
};
const errText = (e: unknown) => ERR[(e as Error).message] ?? "문제가 생겼어요. 다시 시도해 주세요.";

function Recover(p: { preview?: boolean; initial?: string; onBack: () => void; onClose: () => void; start: (v: string) => Promise<unknown>; verify: (v: string, code: string) => Promise<void> }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(p.initial ?? "");
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const code = digits.join("");

  async function send(again = false) {
    setBusy(true); setErr(null);
    try { await p.start(email); setStep("code"); setDigits(Array(6).fill("")); setResent(again); setTimeout(() => boxes.current[0]?.focus(), 0); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  async function confirm() {
    setBusy(true); setErr(null);
    try { await p.verify(email, code); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  function put(i: number, raw: string) {
    const v = raw.replace(/\D/g, "");
    if (v.length > 1) { // 붙여넣기
      const next = Array(6).fill("").map((_, k) => v[k] ?? "");
      setDigits(next); boxes.current[Math.min(v.length, 5)]?.focus(); return;
    }
    const next = [...digits]; next[i] = v; setDigits(next);
    if (v && i < 5) boxes.current[i + 1]?.focus();
  }

  return (
    <>
      <Bar preview={p.preview} title={step === "email" ? "지난 문의 불러오기" : "이메일 확인"} onBack={step === "code" ? () => { setStep("email"); setErr(null); } : p.onBack} onClose={p.onClose} />
      {step === "email" ? (
        <div className="qw-form">
          <div className="lead">
            <h1 className="qw-title" style={{ textWrap: "balance" }}>문의할 때 남긴 이메일을 입력해 주세요</h1>
            <p>이 이메일로 확인 코드를 보내 드려요.</p>
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span className="sr">이메일</span>
            <input className="qw-field" type="email" autoComplete="email" placeholder="name@company.com" value={email}
              aria-invalid={err ? true : undefined} onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && email.trim() && !busy) send(); }} />
          </label>
          {err && <p className="qw-err" role="alert">{err}</p>}
          <button className="qw-btn block" disabled={!email.trim() || busy} aria-busy={busy || undefined} onClick={() => send()}>확인 코드 받기</button>
        </div>
      ) : (
        <div className="qw-form">
          <div className="lead">
            <h1 className="qw-title" style={{ textWrap: "balance" }}>6자리 코드를 입력해 주세요</h1>
            <p><b>{email}</b>으로 코드를 {resent ? "다시 " : ""}보냈어요.</p>
          </div>
          <fieldset style={{ margin: 0, padding: 0, border: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            <legend className="sr">확인 코드</legend>
            <div className="qw-otp" aria-invalid={err ? true : undefined}>
              {digits.map((d, i) => (
                <input key={i} ref={(el) => { boxes.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"}
                  aria-label={`${i + 1}번째 숫자`} value={d} maxLength={i === 0 ? 6 : 1}
                  onChange={(e) => put(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && !d && i > 0) boxes.current[i - 1]?.focus();
                    if (e.key === "Enter" && code.length === 6 && !busy) confirm();
                  }} />
              ))}
            </div>
            <div className="qw-otp-foot">
              <span>5번까지 입력할 수 있어요</span>
              <button className="qw-link" disabled={busy} onClick={() => send(true)}>코드 다시 받기</button>
            </div>
          </fieldset>
          {err && <p className="qw-err" role="alert">{err}</p>}
          <button className="qw-btn block" disabled={code.length !== 6 || busy} aria-busy={busy || undefined} onClick={confirm}>코드 확인</button>
          <p className="tail">메일이 안 보이면 스팸함을 확인해 주세요. <button className="qw-link" onClick={() => { setStep("email"); setErr(null); }}>이메일 다시 입력</button></p>
        </div>
      )}
    </>
  );
}

function ContactEdit(p: { preview?: boolean; current: Identity | null; onBack: () => void; onClose: () => void; save: (value: string) => Promise<void> }) {
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr(null);
    try { await p.save(value); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return (
    <>
      <Bar title="알림 받을 연락처" onBack={p.onBack} onClose={p.onClose} preview={p.preview} />
      <div className="qw-form">
        <div className="lead">
          <h1 className="qw-title">새 이메일을 입력해 주세요</h1>
          {p.current && <p>지금은 <b className="num">{mask(p.current.kind, p.current.value)}</b>으로 알림을 받고 있어요.</p>}
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="sr">이메일</span>
          <input className="qw-field" type="email" autoComplete="email" placeholder="name@company.com" value={value}
            aria-invalid={err ? true : undefined} onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && value.trim() && !busy) go(); }} />
        </label>
        {err && <p className="qw-err" role="alert">{err}</p>}
        <button className="qw-btn block" disabled={!value.trim() || busy} aria-busy={busy || undefined} onClick={go}>저장</button>
      </div>
    </>
  );
}


// 스켈레톤(보드 SkeletonWidget*): 300ms 안에 끝나면 보이지 않는다
const Sk = ({ w, h, c, t, r }: { w?: number | string; h?: number; c?: boolean; t?: boolean; r?: string }) => <span className={`qw-sk${c ? " c" : ""}${t ? " t" : ""}`} style={{ width: w, height: h, borderRadius: r }} />;
const SkMsgs = ({ me, w, name }: { me?: boolean; w: number[]; name: number }) => (
  <div className={`qw-msg${me ? " me" : ""}`} aria-hidden="true">
    {!me && <Sk c w={28} h={28} />}
    <div className="b" style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: me ? "flex-end" : undefined }}>
      <Sk t w={name} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: me ? "flex-end" : undefined }}>
        {w.map((x, i) => <Sk key={i} w={x} h={40} r={me ? "16px 4px 16px 16px" : "4px 16px 16px 16px"} />)}
      </div>
    </div>
  </div>
);
function ThreadSkeleton() {
  return (
    <div className="qw-skw" aria-busy="true">
      <span className="sr" role="status">대화를 불러오는 중</span>
      <div className="qw-marker" aria-hidden="true"><Sk t w={104} /></div>
      <SkMsgs me name={56} w={[240, 160]} /><SkMsgs name={96} w={[220]} /><SkMsgs me name={56} w={[200]} /><SkMsgs name={96} w={[250]} />
    </div>
  );
}
function RowsSkeleton({ n }: { n: number }) {
  return (
    <section className="qw-card qw-skw" aria-busy="true">
      <span className="sr" role="status">불러오는 중</span>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="qw-row" style={{ pointerEvents: "none" }} aria-hidden="true">
          <Sk c w={28} h={28} />
          <span className="body"><span className="head"><Sk w={56 + i * 8} /><span style={{ flex: 1 }} /><Sk t w={44} /></span><Sk w={`${92 - i * 10}%`} /><Sk w={`${60 - i * 5}%`} /></span>
        </div>
      ))}
    </section>
  );
}
function HomeSkeleton() {
  return (
    <div className="qw-skw" aria-busy="true" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <span className="sr" role="status">불러오는 중</span>
      <section className="qw-card" aria-hidden="true">
        <div style={{ padding: "2px 0 10px" }}><Sk t w={88} /></div>
        <div className="qw-row" style={{ pointerEvents: "none" }}>
          <Sk c w={28} h={28} />
          <span className="body"><span className="head"><Sk w={56} /><span style={{ flex: 1 }} /><Sk t w={44} /></span><Sk w="92%" /><Sk w="58%" /></span>
        </div>
      </section>
      <section aria-hidden="true"><Sk w="100%" h={48} r="12px" /></section>
    </div>
  );
}
