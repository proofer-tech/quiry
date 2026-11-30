"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createContext, useContext } from "react";
import { INTL_LOCALE, ko, t as tr, tn as trn, type Locale } from "@/lib/i18n";
import { mergeTheme, themeCss, type Theme } from "@/lib/theme";
import { sanitizeTheme } from "@/lib/settings/theme-validate";
import { type Faq } from "@/lib/widget-faq";
import { attachmentSummary, faqOf, linkOf, type Attachment } from "@/lib/attachments";
import { ATTACHMENT_LIMITS } from "@/lib/attachment-rules";
import MobileInstall from "./MobileInstall";
import { LinkCard } from "@/components/LinkCard";
import { AttachmentFiles, AttachmentImages, filesOf, imagesOf } from "@/components/AttachmentView";
import type { BusinessHours } from "./page";
import WidgetErrorView from "./WidgetError";
import { linkify } from "@/lib/linkify";

type Conv = {
  id: string; status: string; last_message_at: string; last_message_preview: string | null; last_message_sender: string | null;
  contact_unread_count: number; first_message?: string | null; last_operator_name?: string | null; last_operator_avatar?: string | null; last_operator_bg?: string | null; last_operator_letter?: string | null;
};
type Msg = { id: string; sender_type: string; body: string; attachments?: Attachment[]; created_at: string; sender_account_id: string | null };
type Local = { key: string; body: string; state: "sending" | "failed"; at: string; files: File[] };
type Identity = { kind: string; value: string; verified_at: string | null; notify: boolean };
type Op = { id: string; name: string | null; avatar_url: string | null; avatar_bg?: string | null; avatar_letter?: string | null };
type View = { name: "home" } | { name: "list" } | { name: "conv"; id: string | null } | { name: "recover"; value?: string } | { name: "contact" } | { name: "gone" };
type Props = { ws: string; hideBrand?: boolean; widget: string; supabaseUrl: string; publishableKey: string; theme: Theme; businessHours: BusinessHours | null; preview?: boolean; locale: Locale; auto?: boolean; legal: { name: string; url: string } | null; faq: Faq; intro?: { title: string; body: string } | null;
  // 고객 앱(/c/:site): 위젯 화면을 iframe 없이 전체 화면으로 쓴다. 닫기 버튼이 없고 뒤로만 있다. conv 가 있으면 그 대화를 바로 연다
  app?: { slug: string; conv?: string }; pageSlug?: string | null;
  // 고객 앱 하단 탭(서버 컴포넌트 AppNav). 홈과 목록 화면 아래에 붙는다
  nav?: ReactNode };

// 미리보기(?preview=1) 전용 예시 데이터. 화면 안에서만 쓰고 서버로 보내지 않는다.
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const SAMPLE = (L: Locale) => ({
  convs: [
    { id: "p-1", status: "open", last_message_at: ago(12), last_message_preview: tr(L, "widget.chat.sampleOperatorReply"), last_message_sender: "operator", contact_unread_count: 1, first_message: tr(L, "widget.list.sampleTitle"), last_operator_name: tr(L, "widget.chat.sampleOperatorName") },
    { id: "p-2", status: "closed", last_message_at: ago(60 * 30), last_message_preview: tr(L, "widget.list.sampleClosedPreview"), last_message_sender: "contact", contact_unread_count: 0, first_message: tr(L, "widget.list.sampleClosedTitle"), last_operator_name: tr(L, "widget.chat.sampleOperatorName") },
  ] as Conv[],
  identities: [{ kind: "email", value: "seoyeon@example.com", verified_at: ago(60), notify: true }] as Identity[],
  ops: [{ id: "p-op", name: tr(L, "widget.chat.sampleOperatorName"), avatar_url: "/avatars/otter.webp", avatar_bg: "#C7E6F8" }] as Op[],
  msgs: [
    { id: "p-m1", sender_type: "contact", body: tr(L, "widget.chat.sampleCustomerMessage"), created_at: ago(34), sender_account_id: null },
    { id: "p-m2", sender_type: "operator", body: tr(L, "widget.chat.sampleOperatorReply"), created_at: ago(12), sender_account_id: "p-op" },
  ] as Msg[],
});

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
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function hoursLabel(L: Locale, bh: BusinessHours) {
  const d = [...bh.days].sort();
  const days = d.length === 7 ? tr(L, "widget.home.hoursEveryDay") : d.join() === "1,2,3,4,5" ? tr(L, "widget.home.hoursWeekdays") : d.map((x) => tr(L, `widget.home.day${DAY[x]}`)).join(" ");
  return `${days} ${bh.start}-${bh.end}`;
}
const timeOf = (L: Locale, iso: string) => new Date(iso).toLocaleTimeString(INTL_LOCALE[L], { hour: "numeric", minute: "2-digit" });
const fullOf = (L: Locale, iso: string) => new Date(iso).toLocaleString(INTL_LOCALE[L], { dateStyle: "medium", timeStyle: "short" });
const dayOf = (L: Locale, iso: string, today: string) => {
  const d = new Date(iso);
  if (d.toDateString() === new Date().toDateString()) return today;
  return d.toLocaleDateString(INTL_LOCALE[L], { month: "long", day: "numeric", weekday: "long" });
};
const shortWhen = (L: Locale, iso: string) => {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return timeOf(L, iso);
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return tr(L, "widget.list.yesterday");
  return d.toLocaleDateString(INTL_LOCALE[L], { month: "numeric", day: "numeric" });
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
  clip: svg(<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />),
  alert: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></>),
};

const KO_GREETING = ko["widget.chat.defaultGreeting"]; // theme.ts 기본값. 이 값이거나 비면 기본 인사말을 로케일대로 보인다
const LocaleCtx = createContext<Locale>("ko");
// 고객사 개인정보 처리방침 링크(초안 상태면 null 이라 안 보인다)
const LegalCtx = createContext<{ name: string; url: string } | null>(null);
function LegalLine({ className = "qw-legal" }: { className?: string }) {
  const { t } = useT();
  const lg = useContext(LegalCtx);
  if (!lg) return null;
  return <p className={className}><a href={lg.url} target="_blank" rel="noopener">{t("widget.legal.policy", { name: lg.name })}</a></p>;
}
/** 위젯 하위 컴포넌트 공통: 로케일과 t, tn 을 한 번에 */
function useT() {
  const L = useContext(LocaleCtx);
  return { L, t: (k: string, v?: Record<string, string | number>) => tr(L, k, v), tn: (k: string, n: number, v?: Record<string, string | number>) => trn(L, k, n, v) };
}

// 위젯 언어: 서버가 widget_locale(auto 면 Accept-Language)로 정해 내려준다. auto 면 브라우저(navigator.language)로 다시 고른다.
export default function WidgetApp(props: Props) {
  const [L, setL] = useState<Locale>(props.locale);
  useEffect(() => { if (props.auto && !props.preview) setL(navigator.language?.toLowerCase().startsWith("ko") ? "ko" : "en"); }, [props.auto, props.preview]);
  useEffect(() => { document.documentElement.lang = L; }, [L]);
  return <LocaleCtx.Provider value={L}><LegalCtx.Provider value={props.legal}><WidgetInner {...props} /></LegalCtx.Provider></LocaleCtx.Provider>;
}

function WidgetInner({ ws, hideBrand, widget, supabaseUrl, publishableKey, theme: baseTheme, businessHours, preview = false, faq, intro = null, app, pageSlug, nav }: Props) {
  const { L, t, tn } = useT();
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
      const SM = SAMPLE(L);
      if (op === "conversations") return { conversations: SM.convs } as T;
      if (op === "conversation") return { messages: q.includes("p-1") ? SM.msgs : SM.msgs.slice(0, 1), operators: SM.ops } as T;
      throw new Error("preview");
    }
    // files 가 있으면 multipart 로 보낸다(Content-Type 은 브라우저가 경계와 함께 정한다)
    const up = (body?.files as File[] | undefined)?.length ? (body!.files as File[]) : null;
    let payload: string | FormData | undefined = body ? JSON.stringify({ ...body, locale: L }) : undefined; // locale: 서버가 연락처 언어(contacts.locale)로 저장한다
    if (up) {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ ...body, locale: L })) if (k !== "files" && v != null) fd.append(k, String(v));
      for (const f of up) fd.append("file", f, f.name);
      payload = fd;
    }
    const r = await fetch(`/api/widget/${op}${q}`, {
      method: body ? "POST" : "GET",
      headers: { ...(up ? {} : { "Content-Type": "application/json" }), Authorization: `Bearer ${tokenRef.current}`, "x-quiry-workspace": ws, "x-quiry-widget": widget },
      body: payload,
      cache: "no-store",
      signal: op === "boot" ? AbortSignal.timeout(15000) : undefined, // 첫 요청이 15초 넘게 답이 없으면 불러오기 실패 화면
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `http_${r.status}`);
    return j as T;
  }, [ws, widget, preview, L]);

  const refreshList = useCallback(async () => {
    const r = await api<{ conversations: Conv[] }>("conversations", undefined);
    setConvs(r.conversations);
  }, [api]);

  const loadConv = useCallback(async (id: string) => {
    const r = await api<{ messages: Msg[]; operators: Op[] }>("conversation", undefined, `?id=${id}`);
    setMsgs(r.messages);
    setOps(r.operators);
    return r.messages;
  }, [api]);

  // 연결 상태: 브라우저 online/offline과 실시간 구독 상태. 끊겼다 돌아오면 열린 대화를 다시 읽는다
  const [net, setNet] = useState(true);
  const [rt, setRt] = useState(true);
  useEffect(() => {
    setNet(navigator.onLine);
    const on = () => setNet(true), off = () => setNet(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  const offline = !net || !rt;
  useEffect(() => {
    const v = viewRef.current;
    if (!offline && v.name === "conv" && v.id) loadConv(v.id).catch(() => {});
  }, [offline, loadConv]);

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
    if (app) setPanelOpen(true);
    toParent({ type: "ready", hasSession: true, label: t("widget.launcher.label"), close: t("common.close"), color: theme.color?.primary, logo: theme.logo?.light ?? null, launcher: theme.launcher });
  }, [sb, api, theme.color?.primary, theme.launcher]);

  useEffect(() => {
    if (preview) {
      setConvs(SAMPLE(L).convs); setIdentities(SAMPLE(L).identities); setReady(true); setPanelOpen(true);
      // 콘솔 테마 편집기(같은 출처)가 보내는 편집 중 테마. 검증을 거쳐 기본 테마 위에 덮는다
      const onTheme = (e: MessageEvent) => {
        const d = e.data;
        if (e.origin !== location.origin || !d || d.quiry !== true || d.type !== "preview-theme") return;
        const next = mergeTheme(baseTheme, sanitizeTheme(d.theme, L).theme);
        const el = document.getElementById("qw-theme");
        if (el) el.textContent = themeCss(next);
        setTheme(next);
      };
      window.addEventListener("message", onTheme);
      toParent({ type: "ready", hasSession: false, label: t("widget.launcher.label"), close: t("common.close"), color: baseTheme.color?.primary, logo: baseTheme.logo?.light ?? null });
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
      .subscribe((st) => setRt(st === "SUBSCRIBED"));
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
    if (id) { setConvLoading(true); loadConv(id).catch((e) => setView(String(e?.message).includes("conversation_not_found") ? { name: "gone" } : { name: "home" })).finally(() => setConvLoading(false)); }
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
  // 고객 앱: 주소의 대화를 바로 열고, 화면이 바뀌면 주소를 맞춘다(뒤로 가기 없이 replace)
  useEffect(() => { if (app?.conv && !pendingOpen.current) pendingOpen.current = { id: app.conv }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (app && ready) history.replaceState(null, "", view.name === "conv" && view.id ? `/c/${app.slug}/${view.id}` : `/c/${app.slug}`); }, [app, ready, view]);
  const close = () => {
    if (preview) return;
    setPanelOpen(false);
    if (window.parent !== window) { toParent({ type: "close" }); return; }
    // 독립 창(앱 모드)은 부모가 없으므로 창을 직접 닫고, 닫히지 않으면 홈으로 돌아간다.
    window.close();
    setTimeout(() => { if (!window.closed) { setView({ name: "home" }); refreshList().catch(() => {}); } }, 150);
  };
  const goHome = () => { setView({ name: "home" }); refreshList().catch(() => {}); };

  const open = isOpenHours(businessHours);
  const status = businessHours ? (
    <span className="qw-status"><span className={`qw-dot${open ? " on" : ""}`} />{open ? t("widget.home.statusOnline") : t("widget.home.statusAway")} · <span className="num">{hoursLabel(L, businessHours)}</span></span>
  ) : null;
  const ongoing = convs.filter((c) => c.status !== "closed");
  const closed = convs.filter((c) => c.status === "closed");
  const contact = identities.find((i) => i.kind === "email") ?? identities[0] ?? null;

  const brandHead = (
    <div className="qw-brand">
      <span className="qw-logo">{theme.logo?.light ? <img src={theme.logo.light} alt="" /> : initial(theme.name).toLowerCase()}</span>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}><strong>{theme.name}</strong>{status}</div>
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
  // 모든 훅 뒤에서 반환한다(앞에서 반환하면 훅 개수가 달라져 오류 경계로 떨어진다)
  if (bootError) return <WidgetErrorView kind="load" L={L} head={brandHead} onClose={close} onRetry={() => location.reload()} />;
  return (
    <div className={`qw${app ? " qw-app" : ""}${view.name === "conv" || view.name === "recover" || view.name === "contact" ? " plain" : ""}`}>
      {view.name === "gone" && <WidgetErrorView kind="gone" L={L} head={brandHead} onClose={close} onList={() => { setView({ name: "list" }); refreshList().catch(() => {}); }} onNew={() => openConv(null)} />}
      {view.name === "home" && !preview && !app && ready && pageSlug && <MobileInstall L={L} ws={ws} widget={widget} slug={pageSlug} onDone={() => document.querySelector<HTMLElement>(".qw-main button")?.focus()} />}
      {view.name === "home" && (
        <>
          <header className="qw-top">
            {app && <a className="qw-icon" href="/c/" aria-label={t("widget.app.back")}>{Icon.back}</a>}
            <div className="qw-brand" style={app ? { flex: 1, minWidth: 0 } : undefined} data-edit={preview ? "brand" : undefined}>
              <span className="qw-logo">{theme.logo?.light ? <img src={theme.logo.light} alt="" /> : initial(theme.name).toLowerCase()}</span>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <strong>{theme.name}</strong>
                {status}
              </div>
            </div>
            <button className="qw-icon qw-x" aria-label={t("widget.home.closeWidget")} onClick={close}>{Icon.close}</button>
          </header>
          <main className="qw-main">
            {!ready && <HomeSkeleton />}
            {ready && !app && ongoing[0] && (
              <section className="qw-card">
                <h2>{t("widget.home.openConversationsTitle")}</h2>
                <ConvRow c={ongoing[0]} theme={theme} home onOpen={() => openConv(ongoing[0].id)} />
                <div className="qw-sep" style={{ margin: "2px 12px" }} />
                <button className="qw-row more" onClick={() => setView({ name: "list" })}>
                  <span>{t("widget.home.allConversations", { count: convs.length })}</span>{Icon.next}
                </button>
              </section>
            )}
            {ready && app && convs.length > 0 && (
              <section className="qw-card" style={{ display: "flex", flexDirection: "column" }}>
                <h2>{t("widget.app.convsTitle")} <span className="num">{convs.length}</span></h2>
                {[...ongoing, ...closed].map((c, i) => (
                  <div key={c.id}>
                    {i > 0 && <div className="qw-sep" />}
                    <ConvRow c={c} theme={theme} onOpen={() => openConv(c.id)} />
                  </div>
                ))}
              </section>
            )}
            {ready && contact && (
              <section className="qw-card">
                <h2>{t("widget.notify.contactInfoTitle")}</h2>
                <div className="qw-contact">
                  <span className="ic">{contact.kind === "email" ? Icon.mail : Icon.phone}</span>
                  <span className="v">
                    <span className="num">{mask(contact.kind, contact.value)}</span>
                    {contact.verified_at ? <span className="qw-ok"><span className="qw-dot on" aria-hidden="true" />{t("widget.home.verified")}</span> : <span className="qw-pending"><span className="qw-dot" aria-hidden="true" />{t("widget.home.notVerified")}</span>}
                  </span>
                  {contact.kind === "email" && !contact.verified_at
                    ? <button className="qw-ghost" onClick={() => setView({ name: "recover", value: contact.value })}>{t("widget.home.verify")}</button>
                    : <button className="qw-ghost" onClick={() => setView({ name: "contact" })}>{t("widget.home.changeContact")}</button>}
                </div>
              </section>
            )}
            {ready && !convs.length && (
              <div className="qw-empty">
                <button className="qw-link" onClick={() => setView({ name: "recover" })}>{t("widget.home.recoverLink")}</button>
              </div>
            )}
            {!hideBrand && <PoweredBy ws={ws} preview={preview} />}
          </main>
        </>
      )}

      {view.name === "list" && (
        <ListView preview={preview} convs={convs} ongoing={ongoing} closed={closed} theme={theme} ready={ready}
          canRecover={preview || !identities.some((i) => i.verified_at)}
          onOpen={openConv} onRecover={() => setView({ name: "recover" })} />
      )}

      {tabs && (
        <button className="qw-btn qw-fab" data-edit={preview ? "color" : undefined} onClick={() => openConv(null)} disabled={!ready}>{Icon.plus}{t("widget.home.newConversation")}</button>
      )}

      {tabs && app && nav}

      {tabs && !app && (
        <nav className="qw-nav" aria-label={t("widget.home.navMyConversations") && t("widget.home.navLabel")}>
          <button aria-current={view.name === "home" ? "page" : undefined} onClick={goHome}><span className="ic">{Icon.home}</span>{t("widget.home.navHome")}</button>
          <button aria-current={view.name === "list" ? "page" : undefined} onClick={() => { setView({ name: "list" }); refreshList().catch(() => {}); }}>
            <span className="ic">{Icon.chat}{unread > 0 && <span className="qw-dot new" />}</span>{t("widget.home.navMyConversations")}{unread > 0 && <span className="sr">{tn("widget.home.navUnreadSr", unread)}</span>}
          </button>
        </nav>
      )}

      {view.name === "conv" && (
        <Conversation
          key={view.id ?? "new"}
          theme={theme} faq={faq} intro={intro} id={view.id} loading={convLoading} msgs={msgs} ops={ops} identities={identities} status={status} preview={preview}
          onBack={() => { setView(app ? { name: "home" } : ongoing.length > 1 || closed.length ? { name: "list" } : { name: "home" }); refreshList().catch(() => {}); }} onClose={close} app={!!app}
          offline={offline}
          sign={async (path) => (await api<{ url: string }>("attachment-url", { conversation_id: view.id, path })).url}
          send={async (body, faqIdx, since, files) => {
            // 다시 보내기: 끊기기 전에 서버가 이미 저장했다면 다시 저장하지 않는다
            // ponytail: 열린 대화에서만 확인한다. 새 대화의 첫 메시지는 서버 키가 없어 확인하지 못한다
            if (since && view.id && !files.length) {
              const cur = await loadConv(view.id);
              if (cur.some((m) => m.sender_type === "contact" && m.body === body && m.created_at >= since)) return;
            }
            const r = await api<{ conversation_id: string }>("send", { conversation_id: view.id, body, faq: view.id ? undefined : faqIdx, spot: meta.current.spot, page_url: meta.current.page_url, files });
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

// 요금제로 끌 수 있게 컴포넌트 하나로 둔다. iframe 안이라 새 탭으로만 연다.
function PoweredBy({ ws, preview }: { ws: string; preview: boolean }) {
  const { t } = useT();
  const href = `https://quiry.me/?utm_source=widget&utm_medium=footer&utm_campaign=${encodeURIComponent(ws)}`;
  return (
    <a className="qw-powered" href={href} target="_blank" rel="noopener" onClick={preview ? (e) => e.preventDefault() : undefined}>
      <span><img src="/brand/quiry-wordmark.svg" alt="quiry" height={20} className="wm" /> <span className="cta">{t("widget.home.poweredBy")}</span></span>
    </a>
  );
}

function ConvRow({ c, theme, home, onOpen }: { c: Conv; theme: Theme; home?: boolean; onOpen: () => void }) {
  const { L, t, tn } = useT();
  const fresh = c.contact_unread_count > 0;
  const op = c.last_operator_name ?? theme.name ?? "";
  if (home) {
    const fromOp = c.last_message_sender === "operator";
    return (
      <button className="qw-row" onClick={onOpen}>
        <span className="qw-av" aria-hidden="true" style={fromOp && c.last_operator_avatar && c.last_operator_bg ? { background: c.last_operator_bg } : undefined}>{fromOp && c.last_operator_avatar ? <img src={c.last_operator_avatar} alt="" /> : initial(fromOp ? (c.last_operator_letter ?? op) : theme.name)}</span>
        <span className="body">
          <span className="head"><span className="name">{fromOp ? op : t("widget.home.sentByMe")}</span><span className="when">{shortWhen(L, c.last_message_at)}</span></span>
          <span className="pv">{c.last_message_preview ?? c.first_message ?? ""}</span>
        </span>
        {fresh && <span className="qw-dot new" style={{ alignSelf: "center" }} aria-label={t("widget.home.unreadReplyAria")} />}
      </button>
    );
  }
  return (
    <button className="qw-row list" onClick={onOpen}>
      <span className="body">
        <span className="head split"><span className="name">{c.first_message ?? t("widget.list.untitled")}</span><span className="when">{shortWhen(L, c.last_message_at)}</span></span>
        <span className={`pv${fresh ? "" : " sub"}`}>{c.last_message_preview ?? ""}</span>
        {c.status === "closed"
          ? <span className="state">{t("widget.list.closed")}</span>
          : fresh
            ? <span className="state new"><span className="qw-dot new" />{op ? t("widget.list.newReplyFrom", { name: op }) : t("widget.list.newReply")}</span>
            : <span className="state">{c.last_message_sender === "operator" ? t("widget.list.replied") : t("widget.list.awaitingReply")}</span>}
      </span>
    </button>
  );
}

function ListView(p: { preview?: boolean; convs: Conv[]; ongoing: Conv[]; closed: Conv[]; theme: Theme; ready: boolean; canRecover: boolean; onOpen: (id: string | null) => void; onRecover: () => void }) {
  const { L, t, tn } = useT();
  const [tab, setTab] = useState<"ongoing" | "closed">("ongoing");
  const rows = tab === "ongoing" ? p.ongoing : p.closed;
  return (
    <>
      <header className="qw-top" style={{ paddingBottom: 16 }}>
        <h1 className="qw-title">{t("widget.home.navMyConversations")}</h1>
      </header>
      <main className="qw-main">
        <div className="qw-tabs" role="tablist" aria-label={t("widget.list.tabsLabel")}>
          <button role="tab" aria-selected={tab === "ongoing"} onClick={() => setTab("ongoing")}>{t("widget.list.tabOpen", { count: p.ongoing.length })}</button>
          <button role="tab" aria-selected={tab === "closed"} onClick={() => setTab("closed")}>{t("widget.list.tabClosed", { count: p.closed.length })}</button>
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
          <p className="qw-help" style={{ padding: "24px 8px 8px" }}>{tab === "ongoing" ? t("widget.list.emptyOpen") : t("widget.list.emptyClosed")}</p>
        )}
        {p.ready && p.canRecover && (
          <div className="qw-empty">
            <button className="qw-link" onClick={p.onRecover}>{t("widget.home.recoverLink")}</button>
          </div>
        )}
      </main>
    </>
  );
}

function Bar({ title, sub, onBack, onClose, preview, back }: { title: string; sub?: ReactNode; onBack: () => void; onClose: () => void; preview?: boolean; back?: string }) {
  const { L, t, tn } = useT();
  return (
    <header className="qw-bar">
      <button className="qw-icon" aria-label={back} onClick={onBack}>{Icon.back}</button>
      <div className="t"><strong>{title}</strong>{sub}</div>
      <button className="qw-icon qw-x" aria-label={t("widget.home.closeWidget")} onClick={onClose}>{Icon.close}</button>
    </header>
  );
}

function Conversation(p: {
  theme: Theme; faq: Faq; intro?: { title: string; body: string } | null; id: string | null; loading?: boolean; msgs: Msg[]; ops: Op[]; identities: Identity[]; status: ReactNode; preview?: boolean;
  onBack: () => void; onClose: () => void; app?: boolean; offline?: boolean; send: (body: string, faq: number | undefined, since: string | undefined, files: File[]) => Promise<void>; sign: (path: string) => Promise<string>;
  addIdentity: (kind: string, value: string) => Promise<{ needs_verification: boolean }>;
}) {
  const { L, t } = useT();
  const [text, setText] = useState("");
  const [local, setLocal] = useState<Local[]>([]);
  const [skipNotify, setSkipNotify] = useState(false);
  const [pick, setPick] = useState<{ i: number; at: string } | null>(null); // 누른 FAQ. 서버에 가지 않는 화면 안 상태
  const threadRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = threadRef.current; if (el) el.scrollTop = el.scrollHeight; }, [p.msgs.length, local.length, pick]);
  const op = (id: string | null) => p.ops.find((o) => o.id === id);
  const busy = local.some((l) => l.state === "sending");
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [drop, setDrop] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const off = !!p.preview || (!!p.loading && !p.msgs.length);

  // 고른 파일을 첨부 줄에 넣는다. 10MB 를 넘으면 줄에 넣지 않고 한 줄 안내만 띄운다
  function addFiles(list: FileList | File[] | null | undefined) {
    const add = [...(list ?? [])];
    if (!add.length || off) return;
    const big = add.find((f) => f.size > ATTACHMENT_LIMITS.maxBytes);
    const ok = add.filter((f) => f.size <= ATTACHMENT_LIMITS.maxBytes && f.size > 0);
    const room = ATTACHMENT_LIMITS.maxPerMessage - files.length;
    setNote(big ? t("widget.attach.tooLarge", { name: big.name }) : ok.length > room ? t("widget.attach.tooMany", { n: ATTACHMENT_LIMITS.maxPerMessage }) : "");
    if (ok.length) setFiles((fs) => [...fs, ...ok].slice(0, ATTACHMENT_LIMITS.maxPerMessage));
  }
  const dropProps = {
    onDragOver: (e: React.DragEvent) => { if (!off && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } },
    onDragLeave: () => setDrop(false),
    onDrop: (e: React.DragEvent) => { if (off) return; e.preventDefault(); setDrop(false); addFiles(e.dataTransfer.files); },
  };

  async function deliver(body: string, key: string, faq?: number, retry?: Local, sendFiles: File[] = []) {
    const at = retry?.at ?? new Date().toISOString();
    setLocal((ls) => [...ls.filter((l) => l.key !== key), { key, body, state: "sending", at, files: sendFiles }]);
    try {
      await p.send(body, faq, sendFiles.length ? undefined : retry?.at, sendFiles);
      setLocal((ls) => ls.filter((l) => l.key !== key));
    } catch {
      setLocal((ls) => ls.map((l) => (l.key === key ? { ...l, state: "failed" } : l)));
    }
  }
  function submit() {
    const body = text.trim();
    if ((!body && !files.length) || busy) return;
    const sendFiles = files;
    setText(""); setFiles([]); setNote("");
    deliver(body, `l-${Date.now()}`, pick?.i, undefined, sendFiles);
  }

  // 같은 보낸 사람의 메시지가 5분 안에 이어지면 한 묶음이다. 날짜 구분과 이전 문의 기록이 끼면 끊긴다.
  const faqRows = (id: string, q: string, a: string, at: string) => [
    <div key={`fq-${id}`} className="qw-msg me"><div className="b">
      <div className="qw-meta"><time dateTime={at} title={fullOf(L, at)}>{timeOf(L, at)}</time></div>
      <div className="qw-bubbles"><div className="qw-bubble">{q}</div></div>
    </div></div>,
    <div key={`fa-${id}`} className="qw-msg">
      <span className="qw-logo sm" aria-hidden="true">{p.theme.logo?.light ? <img src={p.theme.logo.light} alt="" /> : initial(p.theme.name)}</span>
      <div className="b">
        <div className="qw-meta"><strong>{p.theme.name}</strong><span className="qw-tag">{t("widget.chat.faqTag")}</span><time dateTime={at} title={fullOf(L, at)}>{timeOf(L, at)}</time></div>
        <div className="qw-bubbles"><div className="qw-bubble">{a}</div></div>
      </div>
    </div>,
  ];
  const fresh = !p.id && !p.msgs.length && (!local.length || !!pick);
  const faqOn = fresh && !pick && p.faq.length > 0;
  let lastDay = "";
  const rows: ReactNode[] = [];
  const firstContact = p.msgs.find((x) => x.sender_type === "contact" && !faqOf(x));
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
          <div className="qw-meta">{!g.me && <strong>{name}</strong>}<time dateTime={first.created_at} title={fullOf(L, first.created_at)}>{timeOf(L, first.created_at)}</time></div>
          <div className="qw-bubbles">
            {g.msgs.map((m) => {
              const lk = linkOf(m), im = imagesOf(m.attachments), fl = filesOf(m.attachments);
              // 첨부만 보낸 메시지의 body 는 요약 평문이라 말풍선에 다시 쓰지 않는다. 그림을 못 그리는 종류면 body 가 그대로 보인다
              const own = [...im, ...fl];
              const bodyShown = !own.length || m.body !== attachmentSummary(own);
              return (
                <Fragment key={m.id}>
                  {im.length > 0 && <AttachmentImages atts={im} sign={p.sign} mine={g.me} labels={{ photo: t("widget.chat.photo"), photoOf: t("widget.chat.photoMine") }} />}
                  {(bodyShown || fl.length > 0 || lk) && (
                    <div className="qw-bubble" title={fullOf(L, m.created_at)}>
                      {bodyShown && linkify(m.body)}{lk && <LinkCard l={lk} p="qw" />}
                      {fl.length > 0 && <AttachmentFiles atts={fl} sign={p.sign} />}
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
        </div>
      </div>,
    );
    if (g.me && g.msgs.includes(firstContact!) && !p.identities.length && !skipNotify) {
      rows.push(<NotifyCard key="notify" app={p.app} add={p.addIdentity} onSkip={() => setSkipNotify(true)} />);
    }
  };
  for (const m of p.msgs) {
    const day = dayOf(L, m.created_at, t("widget.chat.today"));
    if (day !== lastDay) { flush(); rows.push(<div className="qw-marker" key={`d-${m.id}`}>{day}</div>); lastDay = day; }
    if (m.sender_type === "system") {
      flush();
      rows.push(<div className="qw-marker note" key={m.id}>{t("widget.chat.historyMarker", { time: timeOf(L, m.created_at) })}</div>);
      continue;
    }
    const fq = m.sender_type === "contact" ? faqOf(m) : null;
    if (fq) { flush(); rows.push(...faqRows(m.id, fq.q, fq.a, m.created_at)); continue; }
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
      <Bar back={t("widget.chat.backToList")} title={p.theme.name ?? ""} sub={p.status} onBack={p.onBack} onClose={p.onClose} preview={p.preview} />
      {p.offline && !p.preview && <div className="qw-banner" role="status"><span className="spin" aria-hidden="true" />{t("widget.chat.offline")}</div>}
      <div ref={threadRef} className={`qw-thread${fresh && !pick ? " start" : ""}`} aria-live="polite" {...dropProps}>
        {p.loading && !p.msgs.length && <ThreadSkeleton />}
        {!p.id && !p.msgs.length && (!local.length || pick) && (
          <>
            {pick && <div className="qw-marker">{dayOf(L, pick.at, t("widget.chat.today"))}</div>}
            <section className="qw-intro" aria-labelledby="qw-intro-t"><h2 id="qw-intro-t">{p.intro?.title || t("widget.chat.introTitle", { name: p.theme.name ?? "" })}</h2><p>{p.intro?.body ? p.intro.body : !p.theme.greeting || p.theme.greeting === KO_GREETING ? t("widget.chat.defaultGreeting") : p.theme.greeting}</p></section>
          </>
        )}
        {faqOn && (
          <section className="qw-faq" aria-labelledby="qw-faq-t">
            <h3 id="qw-faq-t">{t("widget.chat.faqTitle")}</h3>
            <ul>{p.faq.slice(0, 5).map((f, i) => <li key={i}><button type="button" className="qw-faq-q" onClick={() => setPick({ i, at: new Date().toISOString() })}>{f.q}</button></li>)}</ul>
          </section>
        )}
        {!p.id && !p.msgs.length && pick && p.faq[pick.i] && faqRows("pick", p.faq[pick.i].q, p.faq[pick.i].a, pick.at)}
        {rows}
        {local.map((l) => (
          <div key={l.key} className={`qw-msg me ${l.state}`}>
            <div className="b">
              <div className="qw-bubbles">{l.body && <div className="qw-bubble">{linkify(l.body)}</div>}{l.files.length > 0 && <PendingFiles files={l.files} busy={l.state === "sending"} />}</div>
              {l.state === "sending"
                ? <div className="qw-meta">{l.files.length ? t("widget.attach.uploading") : t("common.sending")}</div>
                : <div className="qw-fail" role="alert"><span style={{ width: 14, height: 14, display: "inline-flex" }}>{Icon.alert}</span>{t("widget.chat.sendFailed")}<button onClick={() => deliver(l.body, l.key, undefined, l, l.files)}>{t("widget.chat.resend")}</button></div>}
            </div>
          </div>
        ))}
      </div>
      <div className="qw-foot" {...dropProps}>
        <div className={`qw-compose${drop ? " drop" : ""}`}>
          {files.length > 0 && (
            <div className="qw-pend" aria-label={t("widget.attach.pending")}>
              {files.map((f, i) => <PendingChip key={`${f.name}-${i}`} f={f} remove={() => setFiles((fs) => fs.filter((_, j) => j !== i))} />)}
            </div>
          )}
          {note && <p className="qw-pend-note" role="alert">{note}</p>}
          {busy && local.some((l) => l.state === "sending" && l.files.length) && <span className="sr" role="status">{t("widget.attach.uploading")}</span>}
          <div className="qw-compose-row">
            {/* accept 에 image/* 를 넣으면 휴대폰이 사진 보관함과 카메라를 함께 고르게 해 준다 */}
            <input ref={fileRef} type="file" multiple hidden accept="image/*,application/*,text/*" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <button type="button" className="qw-clip" aria-label={t("widget.attach.clip")} disabled={off} onClick={() => fileRef.current?.click()}>{Icon.clip}</button>
            <label style={{ flex: 1, display: "flex" }}>
              <span className="sr">{t("widget.chat.messageLabel")}</span>
              <textarea rows={1} placeholder={p.preview ? t("widget.chat.previewPlaceholder") : t("widget.chat.placeholder")} value={text} maxLength={4000} disabled={off}
                onChange={(e) => setText(e.target.value)}
                onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
            </label>
            <button className="qw-send" aria-label={t("common.send")} disabled={(!text.trim() && !files.length) || busy} aria-busy={busy || undefined} onClick={submit}>{Icon.up}</button>
          </div>
        </div>
      </div>
    </>
  );
}

// 첨부 미리보기용 주소: 파일이 바뀌거나 사라지면 해제한다
function useObjectUrl(f: File) {
  const [u, setU] = useState<string | null>(null);
  useEffect(() => { if (!f.type.startsWith("image/")) return; const x = URL.createObjectURL(f); setU(x); return () => URL.revokeObjectURL(x); }, [f]);
  return u;
}
const sizeOf = (n: number) => n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`;
// 보내기 전 첨부 줄의 항목: 이미지는 48px 썸네일, 파일은 이름 칩이다. busy 면 아래에 3px 막대가 돈다
function PendingChip({ f, remove, busy }: { f: File; remove?: () => void; busy?: boolean }) {
  const { t } = useT();
  const u = useObjectUrl(f);
  const x = remove && <button type="button" className="qw-pend-x" aria-label={`${f.name} ${t("widget.attach.remove")}`} onClick={remove}>{Icon.close}</button>;
  const bar = busy && <span className="qw-pend-bar" role="progressbar" aria-label={t("widget.attach.uploading")}><i className="run" /></span>;
  return u
    ? <span className="qw-pend-img"><img src={u} alt={f.name} />{bar}{x}</span>
    : <span className="qw-pend-file"><b>{f.name}</b><small>{sizeOf(f.size)}</small>{bar}{x}</span>;
}
// 보내는 중이거나 못 보낸 메시지의 첨부
function PendingFiles({ files, busy }: { files: File[]; busy?: boolean }) {
  const { t } = useT();
  return <div className="qw-pend" aria-label={t("widget.attach.pending")}>{files.map((f, i) => <PendingChip key={`${f.name}-${i}`} f={f} busy={busy} />)}</div>;
}

function NotifyCard({ add, onSkip, app }: { app?: boolean; add: (kind: string, value: string) => Promise<{ needs_verification: boolean }>; onSkip: () => void }) {
  const { L, t, tn } = useT();
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setErr(null);
    try { await add("email", value); } catch (e) { setErr((e as Error).message === "invalid_identity" ? t("widget.error.invalidEmail") : t("widget.notify.saveFailed")); }
    finally { setBusy(false); }
  }
  return (
    <section className="qw-notify" aria-labelledby="qw-notify-t">
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <h2 id="qw-notify-t">{t("widget.notify.title")}</h2>
        <p>{t("widget.notify.body")}</p>
      </div>
      {app && <AppPush />}
      <label className="qw-group" aria-invalid={err ? true : undefined}>
        <span className="sr">{t("widget.notify.emailLabel")}</span>
        <input type="email" placeholder="name@company.com" value={value} onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && value.trim() && !busy) save(); }} />
        <button className="qw-btn sm" disabled={!value.trim() || busy} aria-busy={busy || undefined} onClick={save}>{t("widget.notify.submit")}</button>
      </label>
      <LegalLine />
      {err && <p className="qw-err" role="alert">{err}</p>}
      <button className="qw-link sub" style={{ alignSelf: "flex-start" }} onClick={onSkip}>{t("widget.notify.skip")}</button>
    </section>
  );
}

// 고객 앱 전용: 앱 알림 켜기. 브라우저 알림 권한까지만 받고, 푸시 구독 저장은 고객 앱 알림 티켓(2b433035)이 이 버튼에 잇는다.
function AppPush() {
  const { t } = useT();
  const [perm, setPerm] = useState<NotificationPermission | "none">("default");
  useEffect(() => { setPerm(typeof Notification === "undefined" ? "none" : Notification.permission); }, []);
  if (perm === "none" || perm === "denied") return null;
  return (
    <>
      <button className="qw-btn block" disabled={perm === "granted"} onClick={() => Notification.requestPermission().then(setPerm)}>{perm === "granted" ? t("widget.notify.appOn") : t("widget.notify.appEnable")}</button>
      <p className="qw-help" style={{ textAlign: "center" }}>{t("widget.notify.orEmail")}</p>
    </>
  );
}

const ERR: Record<string, string> = {
  too_many_codes: "widget.error.tooManyCodes", code_mismatch: "widget.error.codeMismatch", code_expired: "widget.error.codeExpired",
  too_many_attempts: "widget.error.tooManyAttempts", invalid_identity: "widget.error.invalidEmail", preview: "widget.error.previewUnavailable",
};
const errText = (L: Locale, e: unknown) => tr(L, ERR[(e as Error).message] ?? "widget.error.generic");

function Recover(p: { preview?: boolean; initial?: string; onBack: () => void; onClose: () => void; start: (v: string) => Promise<unknown>; verify: (v: string, code: string) => Promise<void> }) {
  const { L, t, tn } = useT();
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
    catch (e) { setErr(errText(L, e)); } finally { setBusy(false); }
  }
  async function confirm() {
    setBusy(true); setErr(null);
    try { await p.verify(email, code); } catch (e) { setErr(errText(L, e)); } finally { setBusy(false); }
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
      <Bar preview={p.preview} title={step === "email" ? t("widget.verify.recoverTitle") : t("widget.verify.verifyEmailTitle")} onBack={step === "code" ? () => { setStep("email"); setErr(null); } : p.onBack} onClose={p.onClose} />
      {step === "email" ? (
        <div className="qw-form">
          <div className="lead">
            <h1 className="qw-title" style={{ textWrap: "balance" }}>{t("widget.verify.emailHeading")}</h1>
            <p>{t("widget.verify.emailHelp")}</p>
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span className="sr">{t("widget.notify.emailLabel")}</span>
            <input className="qw-field" type="email" autoComplete="email" placeholder="name@company.com" value={email}
              aria-invalid={err ? true : undefined} onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && email.trim() && !busy) send(); }} />
          </label>
          {err && <p className="qw-err" role="alert">{err}</p>}
          <button className="qw-btn block" disabled={!email.trim() || busy} aria-busy={busy || undefined} onClick={() => send()}>{t("widget.verify.getCode")}</button>
        </div>
      ) : (
        <div className="qw-form">
          <div className="lead">
            <h1 className="qw-title" style={{ textWrap: "balance" }}>{t("widget.verify.codeHeading")}</h1>
            <p>{t(resent ? "widget.verify.codeResent" : "widget.verify.codeSent", { email })}</p>
          </div>
          <fieldset style={{ margin: 0, padding: 0, border: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            <legend className="sr">{t("widget.verify.codeLabel")}</legend>
            <div className="qw-otp" aria-invalid={err ? true : undefined}>
              {digits.map((d, i) => (
                <input key={i} ref={(el) => { boxes.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"}
                  aria-label={t("widget.verify.digitAria", { n: i + 1 })} value={d} maxLength={i === 0 ? 6 : 1} onPaste={(e) => { e.preventDefault(); put(i, e.clipboardData.getData("text")); }}
                  onChange={(e) => put(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && !d && i > 0) boxes.current[i - 1]?.focus();
                    if (e.key === "Enter" && code.length === 6 && !busy) confirm();
                  }} />
              ))}
            </div>
            <div className="qw-otp-foot">
              <span>{t("widget.verify.attemptsHint")}</span>
              <button className="qw-link" disabled={busy} onClick={() => send(true)}>{t("widget.verify.resendCode")}</button>
            </div>
          </fieldset>
          {err && <p className="qw-err" role="alert">{err}</p>}
          <button className="qw-btn block" disabled={code.length !== 6 || busy} aria-busy={busy || undefined} onClick={confirm}>{t("widget.verify.confirmCode")}</button>
          <p className="tail">{t("widget.verify.spamHint")} <button className="qw-link" onClick={() => { setStep("email"); setErr(null); }}>{t("widget.verify.reenterEmail")}</button></p>
        </div>
      )}
    </>
  );
}

function ContactEdit(p: { preview?: boolean; current: Identity | null; onBack: () => void; onClose: () => void; save: (value: string) => Promise<void> }) {
  const { L, t, tn } = useT();
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr(null);
    try { await p.save(value); } catch (e) { setErr(errText(L, e)); } finally { setBusy(false); }
  }
  return (
    <>
      <Bar title={t("widget.notify.contactInfoTitle")} onBack={p.onBack} onClose={p.onClose} preview={p.preview} />
      <div className="qw-form">
        <div className="lead">
          <h1 className="qw-title">{t("widget.notify.newEmailTitle")}</h1>
          {p.current && <p>{t("widget.notify.currentContact", { contact: mask(p.current.kind, p.current.value) })}</p>}
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="sr">{t("widget.notify.emailLabel")}</span>
          <input className="qw-field" type="email" autoComplete="email" placeholder="name@company.com" value={value}
            aria-invalid={err ? true : undefined} onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && value.trim() && !busy) go(); }} />
        </label>
        <LegalLine className="qw-legal form" />
        {err && <p className="qw-err" role="alert">{err}</p>}
        <button className="qw-btn block" disabled={!value.trim() || busy} aria-busy={busy || undefined} onClick={go}>{t("common.save")}</button>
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
  const { L, t, tn } = useT();
  return (
    <div className="qw-skw" aria-busy="true">
      <span className="sr" role="status">{t("widget.chat.loadingConversation")}</span>
      <div className="qw-marker" aria-hidden="true"><Sk t w={104} /></div>
      <SkMsgs me name={56} w={[240, 160]} /><SkMsgs name={96} w={[220]} /><SkMsgs me name={56} w={[200]} /><SkMsgs name={96} w={[250]} />
    </div>
  );
}
function RowsSkeleton({ n }: { n: number }) {
  const { L, t, tn } = useT();
  return (
    <section className="qw-card qw-skw" aria-busy="true">
      <span className="sr" role="status">{t("common.loading")}</span>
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
  const { L, t, tn } = useT();
  return (
    <div className="qw-skw" aria-busy="true" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <span className="sr" role="status">{t("common.loading")}</span>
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
