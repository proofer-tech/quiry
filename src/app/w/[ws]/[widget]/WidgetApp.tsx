"use client";

import { TabBar, NewFabLabel } from "@/components/AppChrome";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cleanDraft } from "@/lib/widget-draft";
import { takeQlk } from "@/lib/qlk-client";
import { createContext, useContext } from "react";
import { INTL_LOCALE, ko, t as tr, tn as trn, type Locale } from "@/lib/i18n";
import { mergeTheme, themeCss, type Theme } from "@/lib/theme";
import { sanitizeTheme } from "@/lib/settings/theme-validate";
import { type Faq } from "@/lib/widget-faq";
import { isSummary, faqOf, linkOf, type Attachment } from "@/lib/attachments";
import { ATTACHMENT_LIMITS } from "@/lib/attachment-rules";
import MobileInstall from "./MobileInstall";
import { LinkCard } from "@/components/LinkCard";
import { AttachmentFiles, AttachmentImages, filesOf, imagesOf } from "@/components/AttachmentView";
import type { BusinessHours } from "./page";
import WidgetErrorView from "./WidgetError";
import { linkify } from "@/lib/linkify";
import { normIdentity } from "@/lib/identity";
import { checkFields, contactFields, type ContactFields, type FieldErrors, type FieldKey } from "@/lib/contact-fields";
import { NewMessagesPill, takeTyping, TypingBubble, useSendQueue, useSendTip, useStickToBottom, useTypingPeers, useTypingSender, type QItem } from "@/lib/chat/chat";

type Conv = {
  id: string; status: string; last_message_at: string; last_message_preview: string | null; last_message_sender: string | null;
  contact_unread_count: number; first_message?: string | null; last_operator_name?: string | null; last_operator_avatar?: string | null; last_operator_bg?: string | null; last_operator_letter?: string | null;
};
type FormCard = { title: string; at: string; message_id: string; rows: { label: string; value: string }[] };
type Msg = { id: string; sender_type: string; body: string; attachments?: Attachment[]; created_at: string; sender_account_id: string | null; client_key?: string | null };
type Row = Msg & { rk: string; item?: QItem<{ files: File[]; faq?: number[] }> };
type Identity = { kind: string; value: string; verified_at: string | null; notify: boolean };
type Op = { id: string; ai?: boolean; name: string | null; avatar_url: string | null; avatar_bg?: string | null; avatar_letter?: string | null };
type NotifyOff = { conversation_id: string; via: string; at: string; title: string };
type View = { name: "home" } | { name: "me" } | { name: "list" } | { name: "conv"; id: string | null } | { name: "recover"; value?: string } | { name: "contact" } | { name: "gone" };
type Props = { ws: string; hideBrand?: boolean; widget: string; supabaseUrl: string; publishableKey: string; theme: Theme; businessHours: BusinessHours | null; preview?: boolean; locale: Locale; auto?: boolean; legal: { name: string; url: string } | null; faq: Faq; intro?: { title: string; body: string } | null;
  // 고객 앱(/c/:site): 위젯 화면을 iframe 없이 전체 화면으로 쓴다. 닫기 버튼이 없고 뒤로만 있다. conv 가 있으면 그 대화를 바로 연다
  app?: { slug: string; conv?: string; key?: string }; pageSlug?: string | null;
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
const NO_LOGIN = new Set(["heartbeat", "read", "typing", "conversations"]); // 로그인 없이 보내면 건너뛰는 호출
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
// 다음 운영 시작: 지금이 운영 시간 안이거나 운영 시간 설정이 없으면 null. 오늘 남았으면 "오늘 10:00", 내일이면 "내일 10:00", 그 뒤면 요일(워크스페이스 시간대 기준)
function nextOpenWhen(L: Locale, bh: BusinessHours | null) {
  if (!bh || !bh.days.length || isOpenHours(bh) !== false) return null;
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: bh.tz }));
  const hm = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = bh.start.split(":").map(Number);
  for (let d = 0; d <= 7; d++) {
    const day = (now.getDay() + d) % 7;
    if (!bh.days.includes(day) || (d === 0 && hm >= sh * 60 + sm)) continue;
    if (d === 0) return tr(L, "widget.notify.whenToday", { time: bh.start });
    if (d === 1) return tr(L, "widget.notify.whenTomorrow", { time: bh.start });
    return tr(L, "widget.notify.whenDay", { day: new Date(Date.UTC(2023, 0, 1 + day)).toLocaleDateString(INTL_LOCALE[L], { weekday: "long", timeZone: "UTC" }), time: bh.start });
  }
  return null;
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
  if (kind === "phone" && v.startsWith("+82")) { const l = `0${v.slice(3)}`; return `${l.slice(0, 3)}-****-${l.slice(-4)}`; } // E.164 를 010-****-5678 모양으로
  return v.length > 4 ? `${v.slice(0, -4).replace(/\d/g, "*")}${v.slice(-4)}` : v;
}
const initial = (s: string | null | undefined) => (s ?? "?").trim().slice(0, 1) || "?";

const svg = (d: ReactNode, w = 1.75) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const Icon = {
  close: svg(<path d="M18 6 6 18M6 6l12 12" />),
  back: svg(<path d="m15 18-6-6 6-6" />),
  next: svg(<path d="m9 18 6-6-6-6" />),
  up: svg(<path d="M12 19V5M5 12l7-7 7 7" />),
  down: svg(<path d="M12 5v14M19 12l-7 7-7-7" />),
  form: svg(<><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></>),
  mail: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>),
  phone: svg(<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />),
  check: svg(<path d="M20 6 9 17l-5-5" />, 2.25),
  pencil: svg(<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />),
  clip: svg(<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />),
  bell: svg(<><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>),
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
  const [fields, setFields] = useState<ContactFields>(() => contactFields(undefined, ["email"])); // 연락처 카드 칸(필수 여부는 서버가 알림 채널까지 합쳐 내려 준다)
  const [contactName, setContactName] = useState<string | null>(null);
  const [adText, setAdText] = useState<string | null>(null); // 광고 동의 문구(약관과 동의가 꺼져 있으면 null 이라 체크가 보이지 않는다)
  const [convs, setConvs] = useState<Conv[]>([]);
  const [notifyOff, setNotifyOff] = useState<NotifyOff[]>([]); // 답변 알림을 끈 문의(내 정보)
  const [offToast, setOffToast] = useState<string | null>(null); // 끄기 링크로 들어왔을 때 방금 끈 문의 id
  const contactFrom = useRef<"home" | "me">("home"); // 연락처 바꾸기를 연 화면(저장하면 거기로 돌아간다)
  const [view, setView] = useState<View>({ name: "home" });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [imported, setImported] = useState(false); // 데이터 가져오기로 옮겨 온 대화
  const [declined, setDeclined] = useState(false); // 알림 연락처 카드에서 다음에 할게요를 누른 대화(서버 값)
  const [convLoading, setConvLoading] = useState(false);
  const [ops, setOps] = useState<Op[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const meta = useRef<{ spot?: string; page_url?: string }>({});
  const pendingUser = useRef<Record<string, unknown> | null>(null);
  const tokenRef = useRef<string | null>(null);
  const loginRef = useRef<() => Promise<void>>(async () => {});
  const loginP = useRef<Promise<void> | null>(null);
  // 코어(core.js)가 사이트 localStorage 에 만든 익명 키. 로더가 위젯 주소 해시(#a=)로 넘긴다. 로그인 때 서버에 보내 같은 고객에 붙인다
  const coreKey = useRef<string | null>(null);
  if (coreKey.current === null && typeof location !== "undefined") coreKey.current = new URLSearchParams(location.hash.slice(1)).get("a") ?? "";
  // quiry link 클릭(처음,마지막): 사이트 위젯은 설치 코드가 iframe 주소 해시(#k=)로 넘기고, 문의 페이지(quiry.me/c, iframe 아님)는
  // 도착 주소의 qlk 를 이 기기에 기억한 값을 쓴다. 서버가 대화 시작과 identify 때 고객 활동에 붙인다
  const qlk = useRef<string | null>(null);
  if (qlk.current === null && typeof location !== "undefined") qlk.current = window.parent === window ? takeQlk() : new URLSearchParams(location.hash.slice(1)).get("k") ?? "";
  const openConvRef = useRef<((id: string, key?: string) => void) | null>(null);
  const openConvRef2 = useRef<((id: string | null) => void) | null>(null);
  const [draft, setDraft] = useState<{ text: string } | null>(null);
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
    // 로그인은 첫 동작 때 한다. 보기만 하는 호출(읽음, 활동 신호, 입력 중, 목록)은 로그인을 만들지 않고 건너뛴다
    if (!tokenRef.current && op !== "boot") {
      if (NO_LOGIN.has(op)) throw new Error("no_session");
      await loginRef.current();
    }
    // files 가 있으면 multipart 로 보낸다(Content-Type 은 브라우저가 경계와 함께 정한다)
    const up = (body?.files as File[] | undefined)?.length ? (body!.files as File[]) : null;
    if (body && qlk.current && (op === "boot" || op === "send")) body = { ...body, qlk: qlk.current };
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
    const r = await api<{ messages: Msg[]; operators: Op[]; formCard?: FormCard | null; conversation?: { import_id?: string | null; notify_declined_at?: string | null } }>("conversation", undefined, `?id=${id}`);
    setFormCard(r.formCard ?? null);
    setImported(!!r.conversation?.import_id);
    setDeclined(!!r.conversation?.notify_declined_at);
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

  // 부트: 이미 세션이 있는 방문자는 바로 기기와 고객을 읽는다. 처음 온 방문자는 로그인하지 않고 공개 사이트 값만 읽는다(첫 동작 때 login)
  const loadBoot = useCallback(async () => {
    const r = await api<{ contactId: string; name?: string | null; identities: Identity[]; conversations: Conv[]; notifyOff?: NotifyOff[]; site?: { contactFields?: ContactFields; adConsent?: string | null } }>("boot", { user: pendingUser.current ?? undefined, host: hostPage(), a: coreKey.current || undefined });
    setContactId(r.contactId);
    setContactName(r.name ?? null);
    if (r.site?.contactFields) setFields(r.site.contactFields);
    setAdText(r.site?.adConsent ?? null);
    setIdentities(r.identities);
    setConvs(r.conversations);
    setNotifyOff(r.notifyOff ?? []);
  }, [api]);
  const useSession = (token: string) => { tokenRef.current = token; sb.realtime.setAuth(token); };

  // 첫 동작(메시지 보내기 등) 때 익명 로그인하고 고객을 만든다. 여러 호출이 겹쳐도 한 번만 한다
  loginRef.current = () => loginP.current ??= (async () => {
    const r = await sb.auth.signInAnonymously();
    if (r.error || !r.data.session) throw r.error ?? new Error("no_session");
    useSession(r.data.session.access_token);
    await loadBoot();
    toParent({ type: "acted" }); // 로더가 담아 둔 방문과 유입을 보낸다(키가 이미 이 사용자에 묶였다)
  })().catch((e) => { loginP.current = null; throw e; });

  const boot = useCallback(async () => {
    const { data } = await sb.auth.getSession();
    const ready0 = () => {
      setReady(true);
      if (app) setPanelOpen(true);
      toParent({ type: "ready", hasSession: !!tokenRef.current, label: t("widget.launcher.label"), close: t("common.close"), color: theme.color?.primary, logo: theme.logo?.light ?? null, launcher: theme.launcher });
    };
    if (data.session || app || pendingOpen.current) {
      // 세션이 이미 있거나(MAU 가 늘지 않는다), 고객 앱과 알림 링크처럼 처음부터 대화가 필요한 열기
      if (data.session) { useSession(data.session.access_token); loginP.current = Promise.resolve(); await loadBoot(); } else await loginRef.current();
      return ready0();
    }
    const site = await fetch(`/api/widget/site?ws=${encodeURIComponent(ws)}&w=${encodeURIComponent(widget)}`, { signal: AbortSignal.timeout(15000) }).then((x) => (x.ok ? x.json() : Promise.reject(new Error(`http_${x.status}`))));
    if (site.contactFields) setFields(site.contactFields);
    setAdText(site.adConsent ?? null);
    ready0();
  }, [sb, loadBoot, ws, widget, app, theme.color?.primary, theme.launcher]);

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
        // open({ message }): 대화 화면이 아니면 새 문의를 열고 입력칸에 채운다(전송하지 않는다). 이미 대화 화면이면 그 대화에 채운다(쓰던 글이 있으면 덮지 않는다)
        const draftText = typeof d.conversation_id === "string" && d.conversation_id ? null : cleanDraft(d.message);
        if (draftText) { setDraft({ text: draftText }); if (viewRef.current.name !== "conv") openConvRef2.current?.(null); }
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
        if (takeTyping(m)) return; // 입력 중 신호는 목록과 대화를 다시 읽지 않는다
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

  // 대화를 보고 있으면 읽음 처리. 탭이 숨겨져 있으면 보내지 않고, 다시 보이는 때 안 읽은 게 있으면 보낸다
  const [tabVisible, setTabVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
  useEffect(() => {
    const f = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  useEffect(() => {
    if (!ready || preview || !panelOpen || !tabVisible || view.name !== "conv" || !view.id) return;
    const c = convs.find((x) => x.id === view.id);
    if (c && c.contact_unread_count > 0) api("read", { conversation_id: view.id }).then(refreshList).catch(() => {});
  }, [ready, preview, panelOpen, tabVisible, view, convs, api, refreshList]);

  // convSeq: 대화 화면을 새로 여는 때만 바뀐다. 새 대화의 첫 메시지로 id 가 생겨도 화면(보내기 줄)은 그대로 둔다
  const [convSeq, setConvSeq] = useState(0);
  const [formCard, setFormCard] = useState<FormCard | null>(null); // 설문으로 시작한 대화의 첫 메시지 카드
  const [viaMail, setViaMail] = useState(false); // 메일 링크(열쇠)로 열린 대화면 안내 띠를 보인다
  const sentConv = useRef<string | null>(null);
  const openConv = (id: string | null) => {
    sentConv.current = null; setConvSeq((n) => n + 1);
    setMsgs([]); setOps([]); setFormCard(null); setViaMail(false); setImported(false); setDeclined(false); setView({ name: "conv", id });
    if (id) { setConvLoading(true); loadConv(id).catch((e) => setView(String(e?.message).includes("conversation_not_found") ? { name: "gone" } : { name: "home" })).finally(() => setConvLoading(false)); }
  };
  // 열쇠(quiry_key)가 있으면 서버가 확인한다: 맞으면 이 기기를 그 연락처에 붙여 열고, 만료면 이메일을 채운 확인 화면으로, 틀리면 홈에 머문다
  // 알림 끄기 링크(메일, 문자)로 들어오면 열쇠 앞에 "off~" 가 붙어 있다: 문의를 열지 않고 내 정보를 보여 주며 방금 끈 문의를 알린다(이미 서버가 껐다)
  const openLinked = (id: string, key0?: string) => {
    if (!key0) return openConv(id);
    const off = key0.startsWith("off~"), key = off ? key0.slice(4) : key0;
    api<{ status: string; value?: string; kind?: string; contactId?: string; conversations?: Conv[]; identities?: Identity[]; notifyOff?: NotifyOff[] }>("open-link", { conversation_id: id, key })
      .then((r) => {
        if (r.status === "opened") {
          setContactId(r.contactId!); setConvs(r.conversations!); setIdentities(r.identities!); setNotifyOff(r.notifyOff ?? []);
          if (off) { setOffToast(id); setView({ name: "me" }); } else { openConv(id); setViaMail(true); }
        }
        else if (r.status === "expired") { afterVerify.current = id; setView({ name: "recover", value: r.kind === "email" ? r.value : undefined }); }
      }).catch(() => {});
  };
  openConvRef2.current = openConv;
  openConvRef.current = (id: string, key?: string) => { if (tokenRef.current) openLinked(id, key); else pendingOpen.current = { id, key }; };
  useEffect(() => { if (ready && pendingOpen.current) { const p = pendingOpen.current; pendingOpen.current = null; openLinked(p.id, p.key); } });
  // 고객 앱: 주소의 대화를 바로 열고, 화면이 바뀌면 주소를 맞춘다(뒤로 가기 없이 replace)
  useEffect(() => { if (app?.conv && !pendingOpen.current) pendingOpen.current = { id: app.conv, key: app.key }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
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

  const addContact = async (v: Vals, via: string, replaceName?: boolean, ad?: boolean) => {
    const r = await api<{ needs_verification: boolean; identities: Identity[] }>("contact-info", { ...v, via, replace_name: replaceName, ad: ad === true });
    setIdentities(r.identities);
    if (v.name.trim() && (replaceName || !contactName)) setContactName(v.name.trim());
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

  const tabs = view.name === "home" || view.name === "list" || view.name === "me";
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
                    : <button className="qw-ghost" onClick={() => { contactFrom.current = "home"; setView({ name: "contact" }); }}>{t("widget.home.changeContact")}</button>}
                </div>
              </section>
            )}
            {ready && !convs.length && (
              <div className="qw-empty">
                <button className="qw-link" onClick={() => setView({ name: "recover" })}>{t("widget.home.recoverLink")}</button>
              </div>
            )}
            {!hideBrand && <PoweredBy preview={preview} />}
          </main>
        </>
      )}

      {view.name === "list" && (
        <ListView preview={preview} convs={convs} ongoing={ongoing} closed={closed} theme={theme} ready={ready}
          canRecover={preview || !identities.some((i) => i.verified_at)}
          onOpen={openConv} onRecover={() => setView({ name: "recover" })} />
      )}

      {view.name === "me" && (
        <MeView identities={identities} off={notifyOff} toast={offToast} app={!!app}
          onChange={() => { contactFrom.current = "me"; setView({ name: "contact" }); }} onVerify={(value) => setView({ name: "recover", value })}
          setChannel={async (kind, on) => { const r = await api<{ identities: Identity[]; notifyOff: NotifyOff[] }>("notify-pref", { kind, notify: on }); setIdentities(r.identities); setNotifyOff(r.notifyOff); }}
          resume={async (id) => { const r = await api<{ notifyOff: NotifyOff[] }>("notify-conv", { conversation_id: id, notify: true }); setNotifyOff(r.notifyOff); if (offToast === id) setOffToast(null); }} />
      )}

      {tabs && view.name !== "me" && (
        <button className="qw-btn qw-fab" data-edit={preview ? "color" : undefined} onClick={() => openConv(null)} disabled={!ready}><NewFabLabel text={t("widget.home.newConversation")} /></button>
      )}

      {tabs && app && nav}

      {tabs && !app && (
        <TabBar kind="widget" label={t("widget.home.navLabel")} tabs={[
          { icon: "home", label: t("widget.home.navHome"), current: view.name === "home", onClick: goHome },
          { icon: "chat", label: t("widget.home.navMyConversations"), current: view.name === "list", dot: unread > 0, sr: tn("widget.home.navUnreadSr", unread), onClick: () => { setView({ name: "list" }); refreshList().catch(() => {}); } },
          { icon: "user", label: t("widget.home.navMe"), current: view.name === "me", onClick: () => { setOffToast(null); setView({ name: "me" }); } },
        ]} />
      )}

      {view.name === "conv" && (
        <Conversation
          key={convSeq} draft={draft} onDraft={() => setDraft(null)}
          theme={theme} faq={faq} intro={intro} id={view.id} loading={convLoading} msgs={msgs} formCard={formCard} viaMail={viaMail ? { value: contact?.value ?? null, slug: app?.slug ?? "" } : null} imported={imported} ops={ops} identities={identities} status={open === false ? null : status} preview={preview}
          onBack={() => { setView(app ? { name: "home" } : ongoing.length > 1 || closed.length ? { name: "list" } : { name: "home" }); refreshList().catch(() => {}); }} onClose={close} app={!!app}
          offline={offline}
          sign={async (path) => (await api<{ url: string }>("attachment-url", { conversation_id: view.id, path })).url}
          typing={(on) => { const id = viewRef.current.name === "conv" ? viewRef.current.id : null; if (id && !preview) api("typing", { conversation_id: id, on }).catch(() => {}); }}
          send={async (body, faqIdx, files, key) => {
            // 같은 key 로 다시 보내면 서버가 이미 저장한 메시지를 돌려준다(중복 없음)
            const cur = viewRef.current;
            const cid = cur.name === "conv" ? cur.id ?? sentConv.current : null;
            const r = await api<{ conversation_id: string; message_id: string }>("send", { conversation_id: cid, body, client_key: key, faq: cid ? undefined : faqIdx?.length ? faqIdx : undefined, spot: meta.current.spot, page_url: meta.current.page_url, files });
            sentConv.current = r.conversation_id;
            if (!cid) setView({ name: "conv", id: r.conversation_id });
            await loadConv(r.conversation_id);
            refreshList().catch(() => {});
            return { message_id: r.message_id };
          }}
          addContact={addContact} adText={adText} fields={fields} contactName={contactName}
          install={!app && !preview && pageSlug ? { ws, widget, slug: pageSlug } : null} nextOpen={nextOpenWhen(L, businessHours)} closed={open === false} declined={declined}
          onDecline={() => {
            const cur = viewRef.current, cid = cur.name === "conv" ? cur.id ?? sentConv.current : null;
            setDeclined(true);
            if (cid && !preview) api("decline-notify", { conversation_id: cid }).catch(() => {});
          }}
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
        <ContactEdit preview={preview} fields={fields} identities={identities} name={contactName} onBack={() => contactFrom.current === "me" ? setView({ name: "me" }) : goHome()} onClose={close}
          save={async (v) => { await addContact(v, "home_email", true); setView(contactFrom.current === "me" ? { name: "me" } : { name: "home" }); }} />
      )}
    </div>
  );
}

// 요금제로 끌 수 있게 컴포넌트 하나로 둔다. iframe 안이라 새 탭으로만 연다.
function PoweredBy({ preview }: { preview: boolean }) {
  const { t } = useT();
  const href = `https://quiry.me/?utm_source=widget&utm_medium=badge`;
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
  theme: Theme; faq: Faq; intro?: { title: string; body: string } | null; id: string | null; loading?: boolean; msgs: Msg[]; formCard?: FormCard | null; viaMail?: { value: string | null; slug: string } | null; imported?: boolean; ops: Op[]; identities: Identity[]; status: ReactNode; preview?: boolean;
  onBack: () => void; onClose: () => void; app?: boolean; offline?: boolean; send: (body: string, faq: number[] | undefined, files: File[], key: string) => Promise<{ message_id?: string }>; typing: (on: boolean) => void; sign: (path: string) => Promise<string>;
  addContact: (v: Vals, via: string, replaceName?: boolean, ad?: boolean) => Promise<{ needs_verification: boolean }>; adText?: string | null; fields: ContactFields; contactName: string | null;
  draft?: { text: string } | null; onDraft?: () => void;
  nextOpen: string | null; closed: boolean; declined: boolean; onDecline: () => void; install?: { ws: string; widget: string; slug: string } | null;
}) {
  const { L, t } = useT();
  const [text, setText] = useState("");
  const textRef = useRef(text); textRef.current = text;
  useEffect(() => {
    if (!p.draft) return;
    if (!textRef.current) { setText(p.draft.text); taRef.current?.focus(); } // 쓰던 글이 있으면 덮지 않는다
    p.onDraft?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.draft]);
  const q = useSendQueue<{ files: File[]; faq?: number[] }>((it) => p.send(it.text, it.payload.faq, it.payload.files, it.key), p.msgs);
  const tsend = useTypingSender(p.typing, !!p.id && !p.preview);
  const peers = useTypingPeers((e) => e.who === "operator" && e.conversation_id === p.id);
  const [doneEmail, setDoneEmail] = useState<{ kind: "email" | "phone" | "name"; value: string } | null>(null); // 이 카드에서 방금 남긴 연락처(그 자리에서만 접힌 줄로 보인다)
  const [changing, setChanging] = useState(false);
  const [picks, setPicks] = useState<{ i: number; at: string }[]>([]); // 누른 FAQ(누른 순서). 서버에 가지 않는 화면 안 상태
  const [direct, setDirect] = useState(false); // '직접 문의하기'를 누른 뒤 입력 전까지 툴팁을 띄운다
  const pick = picks.length ? picks[0] : null;
  // 화면에 그릴 메시지: 서버 메시지 + 아직 서버에 없는 내가 보낸 것(같은 client key 로 같은 자리에서 바뀐다)
  const all: Row[] = [
    ...p.msgs.filter((m) => m.id !== p.formCard?.message_id).map((m) => ({ ...m, rk: q.keyFor(m) })),
    ...q.items.map((i): Row => ({ id: `l-${i.key}`, rk: i.key, item: i, sender_type: "contact", body: i.text, attachments: [], created_at: i.at, sender_account_id: null, client_key: i.key })),
  ];
  const stick = useStickToBottom<HTMLDivElement>(all.map((m) => ({ key: m.rk, mine: m.sender_type === "contact" })), peers.length);
  useEffect(() => { stick.down(); }, [picks.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const op = (id: string | null) => p.ops.find((o) => o.id === id);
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

  // 누르면 입력창을 바로 비우고 말풍선을 최종 자리에 띄운다. 앞 메시지가 가는 중이어도 입력을 잠그지 않는다(줄 서서 하나씩 간다)
  const sendTip = useSendTip(); const taRef = useRef<HTMLTextAreaElement>(null);
  function submit() {
    const body = text.trim();
    if (!body && !files.length) { sendTip.show(t("common.sendEmpty"), taRef.current); return; }
    const sendFiles = files;
    setText(""); setFiles([]); setNote(""); tsend.stop();
    q.enqueue(body, { files: sendFiles, faq: picks.map((x) => x.i) });
    setDirect(false);
  }

  // 같은 보낸 사람의 메시지가 5분 안에 이어지면 한 묶음이다. 날짜 구분과 이전 문의 기록이 끼면 끊긴다.
  const botRow = (id: string, a: string, at: string) => (
    <div key={`fa-${id}`} className="qw-msg">
      <span className="qw-logo sm" aria-hidden="true">{p.theme.logo?.light ? <img src={p.theme.logo.light} alt="" /> : initial(p.theme.name)}</span>
      <div className="b">
        <div className="qw-meta"><strong>{p.theme.name}</strong><span className="qw-tag">{t("widget.chat.faqTag")}</span><time dateTime={at} title={fullOf(L, at)}>{timeOf(L, at)}</time></div>
        <div className="qw-bubbles"><div className="qw-bubble">{a}</div></div>
      </div>
    </div>
  );
  const faqRows = (id: string, q: string, a: string, at: string) => [
    <div key={`fq-${id}`} className="qw-msg me"><div className="b">
      <div className="qw-meta"><time dateTime={at} title={fullOf(L, at)}>{timeOf(L, at)}</time></div>
      <div className="qw-bubbles"><div className="qw-bubble">{q}</div></div>
    </div></div>,
    botRow(id, a, at),
  ];
  const fresh = !p.id && !p.msgs.length && (!q.items.length || !!pick);
  const faqOn = fresh && !pick && p.faq.length > 0;
  const anyMsg = !!(p.id || p.msgs.length || q.items.length);
  const restIdx = p.faq.slice(0, 5).map((_, i) => i).filter((i) => !picks.some((x) => x.i === i));
  const nextOn = !!pick && !anyMsg;
  let lastDay = "";
  const rows: ReactNode[] = [];
  if (p.imported) rows.push(<div className="qw-marker" key="imported">{t("import.marker")}</div>);
  // 카드는 고객의 마지막 메시지 묶음 바로 아래에 둔다. 운영자 첫 공개 답이 오면 그 앞 자리에 머문다
  const firstOp = all.findIndex((x) => x.sender_type === "operator");
  const anchor = [...(firstOp < 0 ? all : all.slice(0, firstOp))].reverse().find((x) => x.sender_type === "contact" && !faqOf(x));
  const showCard = !!anchor && !p.declined && (!p.identities.length || !!doneEmail || changing);
  let grp: { me: boolean; sid: string | null; msgs: Row[] } | null = null;
  const flush = () => {
    if (!grp) return;
    const g = grp, first = g.msgs[0];
    grp = null;
    const o = op(g.sid);
    const name = o?.name ?? p.theme.name ?? "";
    const items = g.msgs.flatMap((m) => (m.item ? [m.item] : []));
    const waiting = items.some((i) => i.status === "queued" || i.status === "sending"), failed = items.some((i) => i.status === "failed");
    rows.push(
      <div key={first.rk} className={`qw-msg${g.me ? " me" : ""}${waiting ? " pending" : ""}${failed ? " failed" : ""}${stick.fresh.has(first.rk) ? " in" : ""}`}>
        {!g.me && <span className="qw-av" aria-hidden="true" style={o?.avatar_url && o.avatar_bg ? { background: o.avatar_bg } : undefined}>{o?.avatar_url ? <img src={o.avatar_url} alt="" /> : initial(o?.avatar_letter ?? name)}</span>}
        <div className="b">
          <div className="qw-meta">{!g.me && <strong>{name}</strong>}{!g.me && o?.ai && <span className="qw-ai">{t("common.aiReply")}</span>}<time dateTime={first.created_at} title={fullOf(L, first.created_at)}>{timeOf(L, first.created_at)}</time></div>
          <div className="qw-bubbles">
            {g.msgs.map((m) => {
              if (m.item) return <div key={m.rk} className="qw-bubble">{m.body && linkify(m.body)}{m.item.payload.files.length > 0 && <PendingFiles files={m.item.payload.files} busy={m.item.status === "sending"} />}</div>;
              const lk = linkOf(m), im = imagesOf(m.attachments), fl = filesOf(m.attachments);
              // 첨부만 보낸 메시지의 body 는 요약 평문이라 말풍선에 다시 쓰지 않는다. 그림을 못 그리는 종류면 body 가 그대로 보인다
              const own = [...im, ...fl];
              const bodyShown = !own.length || !isSummary(m.body, own);
              return (
                <Fragment key={m.rk}>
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
          {items.map((i) => i.status === "failed"
            ? <div key={i.key} className="qw-fail" role="alert"><span style={{ width: 14, height: 14, display: "inline-flex" }}>{Icon.alert}</span>{t("widget.chat.sendFailed")} · <button onClick={() => q.retry(i.key)}>{t("widget.chat.resend")}</button></div>
            : i.payload.files.length && i.status === "sending" ? <div key={i.key} className="qw-meta">{t("widget.attach.uploading")}</div>
            : i.slow && i.status === "sending" ? <div key={i.key} className="qw-meta">{t("common.sending")}</div> : null)}
        </div>
      </div>,
    );
    if (showCard && g.me && g.msgs.includes(anchor!)) {
      rows.push(<NotifyCard key="notify" app={p.app} closed={p.closed} nextOpen={p.nextOpen} done={doneEmail && !changing ? doneEmail : null}
        fields={p.fields} nameKnown={!!p.contactName}
        install={p.install} adText={p.adText} add={async (v, ad) => { const r = await p.addContact(v, "notify_card", undefined, ad); const e = normIdentity("email", v.email), ph = normIdentity("phone", v.phone); setDoneEmail(e ? { kind: "email", value: e.value } : ph ? { kind: "phone", value: ph.value } : { kind: "name", value: v.name.trim() }); setChanging(false); return r; }}
        onChange={() => setChanging(true)} onSkip={p.onDecline} />);
    }
  };
  for (const m of all) {
    const day = dayOf(L, m.created_at, t("widget.chat.today"));
    if (day !== lastDay) { flush(); rows.push(<div className="qw-marker" key={`d-${m.rk}`}>{day}</div>); lastDay = day; }
    if (m.sender_type === "system") {
      flush();
      rows.push(<div className="qw-marker note" key={m.id}>{t("widget.chat.historyMarker", { time: timeOf(L, m.created_at) })}</div>);
      continue;
    }
    if (m.sender_type === "bot") { flush(); rows.push(botRow(m.id, m.body, m.created_at)); continue; } // 자동응답은 상담원이 아니라 우리 쪽 답이다
    const fq = m.sender_type === "contact" ? faqOf(m) : null;
    if (fq?.a) { flush(); rows.push(...faqRows(m.id, fq.q, fq.a, m.created_at)); continue; } // 옛 합쳐진 메시지는 질문과 답 두 줄로 나눠 보인다
    const me = m.sender_type === "contact";
    const sid = me ? null : m.sender_account_id;
    const cur = grp as { me: boolean; sid: string | null; msgs: Row[] } | null;
    const last = cur?.msgs[cur.msgs.length - 1];
    if (cur && last && cur.me === me && cur.sid === sid && new Date(m.created_at).getTime() - new Date(last.created_at).getTime() <= 5 * 60_000) cur.msgs.push(m);
    else { flush(); grp = { me, sid, msgs: [m] }; }
  }
  flush();

  return (
    <>
      <Bar back={t("widget.chat.backToList")} title={p.theme.name ?? ""} sub={p.status} onBack={p.onBack} onClose={p.onClose} preview={p.preview} />
      {p.offline && !p.preview && <div className="qw-banner" role="status"><span className="spin" aria-hidden="true" />{t("widget.chat.offline")}</div>}
      <div ref={stick.ref} className={`qw-thread${fresh && !pick ? " start" : ""}`} aria-live="polite" {...dropProps}>
        {p.viaMail && (
          <div className="qw-key" role="note">
            <span aria-hidden="true">{Icon.mail}</span>
            <span className="t"><span>{t("widget.mailOpen.title")}</span><small>{p.viaMail.value ? t("widget.mailOpen.bodyTo", { value: p.viaMail.value }) : t("widget.mailOpen.body")}</small></span>
            <a href={`/c/${encodeURIComponent(p.viaMail.slug)}?install=1`}>{t("widget.mailOpen.install")}</a>
          </div>
        )}
        {p.formCard && (
          <div className="qw-msg me"><div className="b wide">
            <div className="qw-meta"><time dateTime={p.formCard.at} title={fullOf(L, p.formCard.at)}>{timeOf(L, p.formCard.at)}</time></div>
            <section className="qw-sv" aria-label={t("widget.formCard.label", { title: p.formCard.title })}>
              <header className="qw-sv-h"><span aria-hidden="true">{Icon.form}</span><span><b>{p.formCard.title}</b> {t("widget.formCard.head")}</span></header>
              <dl>{p.formCard.rows.map((r, i) => <Fragment key={i}><dt>{r.label}</dt><dd>{r.value}</dd></Fragment>)}</dl>
            </section>
          </div></div>
        )}
        {p.loading && !p.msgs.length && <ThreadSkeleton />}
        {!p.id && !p.msgs.length && (!q.items.length || pick) && (
          <>
            {pick && <div className="qw-marker">{dayOf(L, pick.at, t("widget.chat.today"))}</div>}
            <section className="qw-intro" aria-labelledby="qw-intro-t"><h2 id="qw-intro-t">{p.intro?.title || t("widget.chat.introTitle", { name: p.theme.name ?? "" })}</h2><p>{p.intro?.body ? p.intro.body : !p.theme.greeting || p.theme.greeting === KO_GREETING ? t("widget.chat.defaultGreeting") : p.theme.greeting}</p></section>
          </>
        )}
        {faqOn && (
          <section className="qw-faq" aria-labelledby="qw-faq-t">
            <h3 id="qw-faq-t">{t("widget.chat.faqTitle")}</h3>
            <ul>{p.faq.slice(0, 5).map((f, i) => <li key={i}><button type="button" className="qw-faq-q" onClick={() => setPicks([{ i, at: new Date().toISOString() }])}>{f.q}</button></li>)}</ul>
          </section>
        )}
        {!p.id && !p.msgs.length && picks.map((x) => p.faq[x.i] && faqRows(`pick${x.i}`, p.faq[x.i].q, p.faq[x.i].a, x.at))}
        {nextOn && (
          <section className="qw-faq next" aria-labelledby="qw-next-t">
            <h3 id="qw-next-t">{t("widget.chat.faqNext")}</h3>
            <ul>
              {restIdx.map((i) => <li key={i}><button type="button" className="qw-faq-q" onClick={() => setPicks((ps) => [...ps, { i, at: new Date().toISOString() }])}>{p.faq[i].q}</button></li>)}
              <li><button type="button" className="qw-faq-q direct" onClick={() => { setDirect(true); taRef.current?.focus(); }}>{Icon.pencil}{t("widget.chat.faqDirect")}</button></li>
            </ul>
          </section>
        )}
        {rows}
        {peers.length > 0 && (() => {
          const o = op(peers[0].account_id ?? null), name = o?.name ?? p.theme.name ?? "";
          return <TypingBubble skin={{ wrap: "qw-msg in", body: "b", meta: "qw-meta", dots: "qw-typing", name: "strong" }} label={t("widget.chat.typingSr", { name })} name={name}
            avatar={<span className="qw-av" aria-hidden="true" style={o?.avatar_url && o.avatar_bg ? { background: o.avatar_bg } : undefined}>{o?.avatar_url ? <img src={o.avatar_url} alt="" /> : initial(o?.avatar_letter ?? name)}</span>} />;
        })()}
      </div>
      {stick.more > 0 && <NewMessagesPill cls="qw-newpill" label={t("widget.chat.newMessages", { n: stick.more })} icon={Icon.down} onClick={stick.down} />}
      <div className="qw-foot" {...dropProps}>
        {direct && nextOn && <div className="qw-tip start" role="status">{t("widget.chat.faqDirectTip")}</div>}
        <div className={`qw-compose${drop ? " drop" : ""}`}>
          {files.length > 0 && (
            <div className="qw-pend" aria-label={t("widget.attach.pending")}>
              {files.map((f, i) => <PendingChip key={`${f.name}-${i}`} f={f} remove={() => setFiles((fs) => fs.filter((_, j) => j !== i))} />)}
            </div>
          )}
          {note && <p className="qw-pend-note" role="alert">{note}</p>}
          <div className="qw-compose-row">
            {/* accept 에 image/* 를 넣으면 휴대폰이 사진 보관함과 카메라를 함께 고르게 해 준다 */}
            <input ref={fileRef} type="file" multiple hidden accept="image/*,application/*,text/*" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <button type="button" className="qw-clip" aria-label={t("widget.attach.clip")} disabled={off} onClick={() => fileRef.current?.click()}>{Icon.clip}</button>
            <label style={{ flex: 1, display: "flex", position: "relative" }}>
              <span className="sr">{t("widget.chat.messageLabel")}</span>
              <textarea ref={taRef} rows={1} placeholder={p.preview ? t("widget.chat.previewPlaceholder") : t("widget.chat.placeholder")} value={text} maxLength={4000} disabled={off}
                onChange={(e) => { setText(e.target.value); tsend.input(e.target.value); if (e.target.value) setDirect(false); }} onBlur={() => setDirect(false)}
                onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
            </label>
            <span className="qw-tipwrap">
              {sendTip.tip && <span className="qw-tip" role="status">{sendTip.tip}</span>}
              <button className="qw-send" aria-label={t("common.send")} aria-disabled={(!text.trim() && !files.length) || undefined} onClick={submit}>{Icon.up}</button>
            </span>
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

// 연락처 카드 칸 값. 이름, 이메일, 휴대폰
type Vals = { name: string; email: string; phone: string };
const NO_VALS: Vals = { name: "", email: "", phone: "" };
const checkVals = (f: ContactFields, v: Vals, hidden: FieldKey[]): FieldErrors => checkFields(f, v, (k, x) => !!normIdentity(k, x), hidden);

// 이름, 이메일, 휴대폰 칸(시안 CmpWidgetNotify). 필수 칸은 *, 선택 칸은 '선택', 알림이 켜진 칸은 칩. 오류는 그 칸 아래에 보인다
function FieldInputs({ fields, hidden, v, set, errs, firstRef, onEnter }: { fields: ContactFields; hidden: FieldKey[]; v: Vals; set: (p: Partial<Vals>) => void; errs: FieldErrors; firstRef?: React.RefObject<HTMLInputElement | null>; onEnter: () => void }) {
  const { t } = useT();
  const rows: { k: FieldKey; label: string; type: string; ph: string; auto: string }[] = [
    { k: "name", label: t("widget.notify.nameLabel"), type: "text", ph: t("widget.notify.namePlaceholder"), auto: "name" },
    { k: "email", label: t("widget.notify.emailLabel"), type: "email", ph: "name@company.com", auto: "email" },
    { k: "phone", label: t("widget.notify.phoneLabel"), type: "tel", ph: "010-0000-0000", auto: "tel" },
  ];
  let first = true;
  return (
    <>
      {rows.filter((r) => !hidden.includes(r.k)).map((r) => {
        const st = fields[r.k], e = errs[r.k], ref = first ? firstRef : undefined;
        first = false;
        return (
          <label key={r.k} className="qw-fld">
            <span className="lb">{r.label}
              {st.required && <span className="req" aria-hidden="true">*</span>}
              {st.locked && <span className="on"><span aria-hidden="true">{Icon.bell}</span>{t("widget.notify.onChip")}</span>}
              {!st.required && <span className="opt">{t("widget.notify.optional")}</span>}
            </span>
            <input ref={ref} type={r.type} inputMode={r.k === "phone" ? "tel" : undefined} placeholder={r.ph} autoComplete={r.auto} value={v[r.k]} aria-required={st.required || undefined} aria-invalid={e ? true : undefined}
              onChange={(x) => set({ [r.k]: x.target.value })} onKeyDown={(x) => { if (x.key === "Enter") onEnter(); }} />
            {e && <span className="err" role="alert">{t(e === "empty" ? `widget.notify.err.${r.k}Empty` : r.k === "email" ? "widget.error.invalidEmail" : "widget.notify.err.phoneInvalid")}</span>}
          </label>
        );
      })}
    </>
  );
}

// 대화 안 기다림 안내와 알림 연락처 카드(시안 CmpWidgetNotify). 위젯과 고객 앱(/c)이 함께 쓴다. done 이면 접힌 한 줄
function NotifyCard({ add, onSkip, onChange, app, closed, nextOpen, done, install, fields, nameKnown, adText }: { adText?: string | null; install?: { ws: string; widget: string; slug: string } | null; app?: boolean; closed: boolean; nextOpen: string | null; done: { kind: "email" | "phone" | "name"; value: string } | null; fields: ContactFields; nameKnown: boolean; add: (v: Vals, ad: boolean) => Promise<{ needs_verification: boolean }>; onSkip: () => void; onChange: () => void }) {
  const { t } = useT();
  const [v, setV] = useState<Vals>(NO_VALS);
  const [errs, setErrs] = useState<FieldErrors>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ad, setAd] = useState(false); // 광고 동의는 선택이고 기본 꺼짐
  const [full, setFull] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasDone = useRef(false);
  const hidden: FieldKey[] = nameKnown ? ["name"] : [];
  useEffect(() => { if (!done && wasDone.current) inputRef.current?.focus(); wasDone.current = !!done; }, [done]);
  async function save() {
    if (busy) return;
    const e = checkVals(fields, v, hidden);
    setErrs(e); setErr(null);
    if (Object.keys(e).length) { setErr(e.none ? t("widget.notify.err.none") : null); return; }
    setBusy(true);
    try { await add(v, ad && !!adText && !!v.email.trim()); setV(NO_VALS); setAd(false); } catch { setErr(t("widget.notify.saveFailed")); }
    finally { setBusy(false); }
  }
  if (done) return (
    <section className={`qw-notify done${install && !app ? " hooked" : ""}`} aria-label={t("widget.notify.contactInfoTitle")}>
      <div className="row">
        <span className="ok" aria-hidden="true">{Icon.check}</span>
        <div className="dv">
          <b>{done.kind === "email" ? t("widget.notify.doneLine", { email: mask("email", done.value) }) : done.kind === "phone" ? t("widget.notify.doneLinePhone", { phone: mask("phone", done.value) }) : t("widget.notify.doneLineName")}</b>
          <p>{done.kind === "phone" ? t("widget.notify.doneSubPhone") : done.kind === "name" ? t("widget.notify.doneSubName") : t("widget.notify.doneSub")}</p>
        </div>
        <button className="qw-link" onClick={onChange}>{t("widget.notify.change")}</button>
      </div>
      {!app && install && <PushHook {...install} />}
    </section>
  );
  const off = closed && !!nextOpen; // 운영 시간 설정이 없거나 계산할 수 없으면 운영 중과 같게
  return (
    <section className="qw-notify" aria-labelledby="qw-notify-t">
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <span className="who"><span className={`qw-dot${off ? "" : " on"}`} />{t(off ? "widget.notify.offHours" : "widget.notify.received")}</span>
        <h2 id="qw-notify-t">{off ? t("widget.notify.nextOpen", { when: nextOpen! }) : t("widget.notify.title")}</h2>
        <p>{t(app ? "widget.notify.bodyApp" : "widget.notify.bodyContact")}</p>
      </div>
      {app && <AppPush />}
      <FieldInputs fields={fields} hidden={hidden} v={v} set={(p) => setV({ ...v, ...p })} errs={errs} firstRef={inputRef} onEnter={save} />
      {adText && !hidden.includes("email") && (
        <div className="qw-ad">
          <label className="qw-check"><input type="checkbox" checked={ad} onChange={(x) => setAd(x.target.checked)} /><span>{t("widget.ad.label")} <button type="button" className="qw-link" aria-expanded={full} onClick={() => setFull(!full)}>{t("widget.ad.full")}</button></span></label>
          {full && <p className="qw-ad-body">{adText}</p>}
        </div>
      )}
      {err && <p className="qw-err" role="alert">{err}</p>}
      <button className={`qw-btn block${app ? " sub" : ""}`} aria-busy={busy || undefined} onClick={save}>{t("widget.notify.save")}</button>
      {adText && <p className="qw-ad-note">{t("widget.ad.note")}</p>}
      <div className="foot"><LegalLine /><button className="qw-link sub" onClick={onSkip}>{t("widget.notify.skip")}</button></div>
    </section>
  );
}

// 이메일을 남긴 뒤 앱 푸시 안내 한 줄. 데스크톱을 포함해 기기를 가리지 않고, 이미 앱으로 열었으면(standalone) 그리지 않는다.
// 설치 안내는 첫 열기 시트(MobileInstall)와 같다: quiry.me/c/{사이트} 를 새 탭으로 연다. 코드는 미리 받아 둔다(새 탭 열기가 사용자 동작 안에서 끝나야 해서)
function PushHook({ ws, widget, slug }: { ws: string; widget: string; slug: string }) {
  const { t } = useT();
  const [code, setCode] = useState<string | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    if (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true) { setInstalled(true); return; }
    fetch("/api/widget/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ws, widget }) })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && typeof j.code === "string") setCode(j.code); }).catch(() => {});
  }, [ws, widget]);
  if (installed) return null;
  return (
    <div className="hook">
      <span className="bell" aria-hidden="true">{Icon.bell}</span>
      <div className="dv"><b>{t("widget.notify.pushHook.title")}</b><p>{t("widget.notify.pushHook.body")}</p></div>
      <a className="qw-btn sm sub" href={`https://quiry.me/c/${encodeURIComponent(slug)}?source=widget&install=1${code ? `&code=${encodeURIComponent(code)}` : ""}`} target="_blank" rel="noopener">{t("widget.notify.pushHook.cta")}</a>
    </div>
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
      <div className="or">{t("widget.notify.orContact")}</div>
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

// 내 정보(보드 WidgetMe, WidgetMeOff): 알림 받을 연락처, 답변 알림 채널 스위치, 알림을 끈 문의. 알림을 꺼도 답변은 내 문의에 남는다
function MeView(p: { identities: Identity[]; off: NotifyOff[]; toast: string | null; app: boolean; onChange: () => void; onVerify: (v: string) => void; setChannel: (kind: "email" | "phone", on: boolean) => Promise<void>; resume: (id: string) => Promise<void> }) {
  const { L, t } = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const run = async (k: string, f: () => Promise<void>) => { if (busy) return; setBusy(k); setErr(false); try { await f(); } catch { setErr(true); } finally { setBusy(null); } };
  const email = p.identities.find((i) => i.kind === "email") ?? null, phone = p.identities.find((i) => i.kind === "phone") ?? null;
  const just = p.toast ? p.off.find((o) => o.conversation_id === p.toast) : null;
  const viaOf = (o: NotifyOff) => o === just && o.via !== "widget" ? t(o.via === "sms_link" ? "widget.me.offJustSms" : "widget.me.offJustMail")
    : t(o.via === "sms_link" ? "widget.me.offViaSms" : o.via === "mail_link" ? "widget.me.offViaMail" : "widget.me.offViaWidget", { date: new Date(o.at).toLocaleDateString(INTL_LOCALE[L], { month: "numeric", day: "numeric" }) });
  const sw = (id: IdentityKind, on: boolean, label: string) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`me-sw${on ? "" : " off"}`} disabled={!!busy} onClick={() => run(id, () => p.setChannel(id, !on))} />
  );
  return (
    <>
      <header className="qw-top" style={{ paddingBottom: 16 }}><h1 className="qw-title">{t("widget.me.title")}</h1></header>
      {p.toast && (
        <div className="me-toast" role="status"><span>{t("widget.me.toast")}</span><button type="button" disabled={!!busy} onClick={() => run("undo", () => p.resume(p.toast!))}>{t("widget.me.undo")}</button></div>
      )}
      <main className="qw-main">
        <section className="qw-card">
          <h2>{t("widget.me.contactTitle")}</h2>
          <div className="me-row">
            <span className="ic">{Icon.mail}</span>
            <span className="v"><span className="num">{email?.value ?? t("widget.me.emailNone")}</span>{email && (email.verified_at ? <small style={{ color: "var(--q-success)" }}>{t("widget.me.verified")}</small> : null)}</span>
            {email && !email.verified_at
              ? <button type="button" className="qw-ghost" onClick={() => p.onVerify(email.value)}>{t("widget.me.verify")}</button>
              : <button type="button" className="qw-ghost" onClick={p.onChange}>{t(email ? "widget.me.change" : "widget.me.add")}</button>}
          </div>
          <div className="qw-sep" />
          <div className="me-row">
            <span className="ic">{Icon.phone}</span>
            <span className="v"><span className="num">{phone?.value ?? t("widget.me.phoneNone")}</span>{phone && <small>{t("widget.me.phoneUse")}</small>}</span>
            <button type="button" className="qw-ghost" onClick={p.onChange}>{t(phone ? "widget.me.change" : "widget.me.add")}</button>
          </div>
        </section>
        <section className="qw-card">
          <h2>{t("widget.me.replyTitle")}</h2>
          <div className="me-row"><span className="v"><span>{t("widget.me.mailOn")}</span><small>{t("widget.me.mailHelp")}</small></span>{email ? sw("email", email.notify, t("widget.me.mailAria")) : null}</div>
          <div className="qw-sep" />
          <div className="me-row"><span className="v"><span>{t("widget.me.smsOn")}</span><small>{t("widget.me.smsHelp")}</small></span>{phone ? sw("phone", phone.notify, t("widget.me.smsAria")) : null}</div>
        </section>
        <section className="qw-card">
          <h2>{t("widget.me.offTitle")}</h2>
          {p.off.length === 0 && <div className="me-row"><span className="v"><small>{t("widget.me.offEmpty")}</small></span></div>}
          {p.off.map((o) => (
            <div key={o.conversation_id} className={`me-row${o === just ? " me-hl" : ""}`}>
              <span className="v"><span>{o.title || t("widget.me.untitled")}</span><small>{viaOf(o)}</small></span>
              <button type="button" className="qw-ghost" disabled={!!busy} onClick={() => run(o.conversation_id, () => p.resume(o.conversation_id))}>{t("widget.me.resume")}</button>
            </div>
          ))}
        </section>
        {err && <p className="qw-err" role="alert">{t("widget.me.error")}</p>}
        <p className="me-note">{t("widget.me.note")}</p>
      </main>
    </>
  );
}
type IdentityKind = "email" | "phone";

function ContactEdit(p: { preview?: boolean; fields: ContactFields; identities: Identity[]; name: string | null; onBack: () => void; onClose: () => void; save: (v: Vals) => Promise<void> }) {
  const { L, t } = useT();
  const cur = (k: string) => p.identities.find((i) => i.kind === k)?.value ?? "";
  const [v, setV] = useState<Vals>({ name: p.name ?? "", email: cur("email"), phone: cur("phone") });
  const [errs, setErrs] = useState<FieldErrors>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    if (busy) return;
    const e = checkVals(p.fields, v, []);
    setErrs(e); setErr(null);
    if (Object.keys(e).length) { setErr(e.none ? t("widget.notify.err.none") : null); return; }
    setBusy(true);
    try { await p.save(v); } catch (x) { setErr(errText(L, x)); } finally { setBusy(false); }
  }
  return (
    <>
      <Bar title={t("widget.notify.contactInfoTitle")} onBack={p.onBack} onClose={p.onClose} preview={p.preview} />
      <div className="qw-form">
        <FieldInputs fields={p.fields} hidden={[]} v={v} set={(x) => setV({ ...v, ...x })} errs={errs} onEnter={go} />
        <LegalLine className="qw-legal form" />
        {err && <p className="qw-err" role="alert">{err}</p>}
        <button className="qw-btn block" aria-busy={busy || undefined} onClick={go}>{t("common.save")}</button>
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
