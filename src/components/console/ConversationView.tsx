"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { enterAction, isMulti } from "@/lib/compose-key";
import { ATTACHMENT_LIMITS } from "@/lib/attachment-rules";
import { consoleApi, uploadAttachment } from "./api";
import { Popover } from "./Popover";
import { t as tr, tn as trn, type Locale } from "@/lib/i18n";
import { fmtDay, fmtFull, fmtTime, tjsx } from "./fmt";
import Icon from "./Icon";
import Avatar from "./Avatar";
import { bodyIsSummary, faqOf, linkOf, splitLegacyFaq, type Attachment } from "@/lib/attachments";
import { linkify } from "@/lib/linkify";
import { fmtSize } from "./Lightbox";
import ContactLink from "./ContactLink";
import { Lightbox, type ImgAtt } from "./Lightbox";
import { LinkCard } from "@/components/LinkCard";
import { NewMessagesPill, TypingBubble, useSendQueue, useSendTip, useStickToBottom, useTypingPeers, useTypingSender, type QItem } from "@/lib/chat/chat";

type Member = { id: string; email: string; name: string | null; avatar_url: string | null; avatar_animal: string | null; avatar_color: string | null };
type Msg = { id: string; sender_type: string; sender_account_id: string | null; kind: string; body: string; attachments?: Attachment[]; created_at: string; client_key?: string | null; ai?: boolean; via?: string | null; sender_view?: { name?: string } | null; sender_token_name?: string | null };
type Row = Msg & { rk: string; item?: QItem<{ attachments: Attachment[] }> };
type Detail = {
  conversation: { id: string; contact_id: string; status: string; assignee_account_id: string | null; snoozed_until: string | null; page_url: string | null; spot: string | null; created_at: string; has_full_history: boolean; source: string; operator_unread_count: number; contact_last_read_at: string | null };
  messages: Msg[];
  contact: { label: string; avatar_animal: string | null; avatar_color: string | null; identities: { kind: string; verified_at: string | null }[] } | null;
  viewers: string[];
  formCard?: { id: string; title: string; unverifiedEmail: boolean; at: string | null; rows: { label: string; hidden: boolean; value: string }[]; total: number; href: string } | null;
  notices?: { first_sent_at: string; kinds: string[]; times: { kind: string; at: string }[] }[];
  contactReads?: string[];
};
type Perms = { reply: boolean; note: boolean; assign: boolean; status: boolean };
type Entry = { at: string; msg?: Row; notice?: { kinds: string[]; times: { kind: string; at: string }[] } };

const SNOOZE = [["console.conversation.snooze1h", 1], ["console.conversation.snooze3h", 3], ["console.conversation.snoozeTomorrow", -1], ["console.conversation.snooze3d", 72]] as const;
const NOTICE_KIND: Record<string, string> = { email: "email", sms: "sms", web_push: "webPush", webhook: "webhook" };

function snoozeUntil(h: number) {
  if (h > 0) return new Date(Date.now() + h * 3600_000).toISOString();
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
  const offset = new Date().getTime() - new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" })).getTime();
  return new Date(d.getTime() + offset).toISOString();
}

// 대화 열: 헤더(이름, 확인됨, 담당자, 보류, 종료) / 기록 / 작성창. 고객은 파란 말풍선, 운영자는 회색 말풍선, 내부 메모는 노란 면.
const imagesOf = (m: { attachments?: Attachment[] }) => (m.attachments ?? []).filter((a): a is ImgAtt => a.type === "image" && !!a.url);
const filesOf = (m: { attachments?: Attachment[] }) => (m.attachments ?? []).filter((a): a is Extract<Attachment, { type: "file" }> => a.type === "file" && !!a.url);

function Who({ id, name, tip }: { id: string; name: string; tip: string }) {
  return <span className="q-who" tabIndex={0} aria-describedby={id}><b>{name}</b><span className="tt" role="tooltip" id={id}>{tip}</span></span>;
}

export default function ConversationView({ ws, locale, detail, members, me, perms, backHref, infoHref }: { ws: string; locale: Locale; backHref: string; infoHref: string; detail: Detail; members: Member[]; me: string; perms: Perms }) {
  const router = useRouter();
  const t = (key: string, vars?: Record<string, string | number>) => tr(locale, key, vars);
  const c = detail.conversation;
  const [mode, setMode] = useState<"message" | "note">(perms.reply ? "message" : "note");
  const [text, setText] = useState("");
  const [big, setBig] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [full, setFull] = useState<string[]>([]); // 첨부 저장 공간이 차서 올리지 못한 파일 이름(서버가 attach_full 로 막는다)
  const [sending, startSend] = useTransition();
  const [acting, startAct] = useTransition();
  const [actKey, setActKey] = useState("");
  const [lb, setLb] = useState<{ list: ImgAtt[]; i: number; from: HTMLElement } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // 보내기 전 첨부 줄: 고르는 즉시 올리고, 올린 것만 보낸다
  type Pend = { id: number; name: string; ratio: number; att?: Attachment; error?: string };
  const [pend, setPend] = useState<Pend[]>([]);
  const pendId = useRef(0);
  // 고객에게 답장은 즉시 표시 + 줄 세우기. 내부 메모는 예전처럼 서버 왕복 뒤에 뜬다
  const q = useSendQueue<{ attachments: Attachment[] }>(async (it) => {
    const r = await consoleApi<{ message_id?: string }>(ws, "send", { conversation_id: c.id, body: it.text, kind: "message", attachments: it.payload.attachments, client_key: it.key });
    router.refresh();
    return r;
  }, detail.messages);
  const tsend = useTypingSender((on) => { consoleApi(ws, "typing", { conversation_id: c.id, on, kind: "message" }).catch(() => {}); }, perms.reply && mode === "message");
  const peers = useTypingPeers((e) => e.conversation_id === c.id && !(e.who === "operator" && e.account_id === me));
  const customerTyping = peers.some((e) => e.who === "contact");
  const coTyper = peers.find((e) => e.who === "operator");
  // 운영자 이름 칸의 툴팁: 실제로 보낸 멤버(API 토큰이면 토큰 이름과 만든 멤버). 멤버가 지워졌으면 지운 멤버로
  const tipOf = (m: Msg) => {
    const mem = members.find((x) => x.id === m.sender_account_id), n = mem ? mem.name ?? mem.email : "";
    if (m.sender_token_name) return mem ? t("console.conversation.tipToken", { token: m.sender_token_name, name: n }) : t("console.conversation.tipTokenDeleted", { token: m.sender_token_name });
    return mem ? t("console.conversation.tipHuman", { name: n, i: locale === "ko" && /[가-힣]/.test(n.slice(-1)) && (n.charCodeAt(n.length - 1) - 0xac00) % 28 === 0 ? "가" : "이" }) : t("console.conversation.tipDeleted");
  };
  const nameOf = (id: string | null) => { const m = members.find((x) => x.id === id); return m?.name ?? m?.email ?? t("console.common.memberFallback"); };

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


  // 보내기와 머리 동작은 진행 상태를 따로 가진다. 머리 동작이 보내기 버튼을 건드리지 않게 한다.
  const run = (start: typeof startSend, op: string, body: Record<string, unknown>, after?: () => void) => start(async () => {
    setErr(null);
    try { await consoleApi(ws, op, { conversation_id: c.id, ...body }); after?.(); router.refresh(); } catch (e) { setErr((e as Error).message); }
  });
  const act = (key: string, op: string, body: Record<string, unknown>) => { setActKey(key); run(startAct, op, body); };

  const uploading = pend.some((p) => !p.att && !p.error);
  const ready = pend.filter((p) => p.att).map((p) => p.att as Attachment);
  const patch = (id: number, v: Partial<Pend>) => setPend((l) => l.map((p) => (p.id === id ? { ...p, ...v } : p)));
  const addFiles = (list: File[]) => {
    setErr(null);
    const room = ATTACHMENT_LIMITS.maxPerMessage - pend.length;
    if (list.length > room) setErr(t("console.compose.attachTooMany", { count: ATTACHMENT_LIMITS.maxPerMessage }));
    list.slice(0, Math.max(room, 0)).forEach((f) => {
      const id = ++pendId.current;
      if (f.size > ATTACHMENT_LIMITS.maxBytes) { setPend((l) => [...l, { id, name: f.name, ratio: 0, error: "file_too_large" }]); setErr(t("console.compose.attachTooBig", { size: ATTACHMENT_LIMITS.maxBytes / 1048576 })); return; }
      setPend((l) => [...l, { id, name: f.name, ratio: 0 }]);
      uploadAttachment(ws, c.id, mode, f, (ratio) => patch(id, { ratio }))
        .then((att) => patch(id, { att, ratio: 1 }))
        .catch((e: Error) => {
          setPend((l) => l.filter((p) => p.id !== id));
          if (e.message === "attach_full") { setFull((l) => [...l, f.name]); return; }
          setErr(e.message === "unsupported_type" ? t("console.compose.attachBadType") : e.message === "file_too_large" ? t("console.compose.attachTooBig", { size: ATTACHMENT_LIMITS.maxBytes / 1048576 }) : t("console.compose.attachFailed"));
        });
    });
  };
  const sendTip = useSendTip(); const taRef = useRef<HTMLTextAreaElement>(null);
  const canSend = !uploading && (!!text.trim() || ready.length > 0);
  const multi = isMulti(text, big);
  // 입력칸은 내용 높이만큼 늘고, 최소-최대 높이는 CSS 가 정한다(여러 줄 320px, 크게 쓰기 min(420px, 50vh))
  useLayoutEffect(() => { const el = taRef.current; if (!el) return; el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }, [text, big, mode]);
  const send = () => {
    const body = text.trim();
    if (!canSend) { sendTip.show(uploading ? t("console.compose.attachUploading") : t("common.sendEmpty"), taRef.current); return; }
    if (mode === "note") return run(startSend, "send", { body, kind: mode, attachments: ready }, () => { setText(""); setPend([]); });
    // 누르면 입력창을 바로 비우고 말풍선을 최종 자리에 띄운다. 앞 메시지가 가는 중이어도 입력을 잠그지 않는다
    setErr(null); setText(""); setPend([]); tsend.stop();
    q.enqueue(body, { attachments: ready });
  };
  const others = detail.viewers.filter((v) => v !== me);
  const verified = detail.contact?.identities.find((i) => i.verified_at);
  const formUnverified = !verified && !!detail.formCard?.unverifiedEmail;
  const site = (() => { try { return c.page_url ? new URL(c.page_url).hostname : ""; } catch { return ""; } })();
  const rows: Row[] = [
    ...detail.messages.flatMap((m) => splitLegacyFaq(m).map((x, i): Row => ({ ...x, rk: i ? `${q.keyFor(m)}:a` : q.keyFor(m), id: i ? `${m.id}:a` : m.id }))),
    ...q.items.map((i): Row => ({ id: `l-${i.key}`, rk: i.key, item: i, sender_type: "operator", sender_account_id: me, kind: "message", body: i.text, attachments: i.payload.attachments, created_at: i.at, client_key: i.key })),
  ];
  const stick = useStickToBottom<HTMLDivElement>(rows.filter((m) => m.kind !== "note" || m.item).map((m) => ({ key: m.rk, mine: m.sender_type === "operator" })), customerTyping);
  // 설문 카드가 첫 메시지를 대신한다: 설문으로 시작한 대화의 맨 앞 고객 메시지는 말풍선을 그리지 않는다
  const first0 = detail.formCard ? rows.find((m) => m.kind !== "note" && m.sender_type !== "system") : undefined;
  const skipId = first0 && first0.sender_type === "contact" && !first0.attachments?.length ? first0.rk : null;
  const entries: Entry[] = [
    ...rows.filter((m) => m.rk !== skipId).map((m) => ({ at: m.created_at, msg: m })),
    ...(detail.notices ?? []).map((n) => ({ at: n.first_sent_at, notice: { kinds: n.kinds, times: n.times } })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const cur = members.find((m) => m.id === c.assignee_account_id) ?? null;
  const who = detail.contact?.label ?? t("console.common.customer");
  // 같은 보낸 사람의 일반 메시지가 5분 안에 이어지면 한 묶음이다. 이벤트 줄, 메모, 날짜 구분이 끼면 끊긴다.
  type Item =
    | { t: "sep"; key: string; day: string }
    | { t: "notice"; key: string; at: string; kinds: string[]; times: { kind: string; at: string }[]; read?: boolean }
    | { t: "read"; key: string; at: string }
    | { t: "sys"; key: string; msg: Msg }
    | { t: "memo"; key: string; msg: Msg }
    | { t: "group"; key: string; me: boolean; who: string; msgs: Row[] };
  const items: Item[] = [];
  let lastDay = "";
  entries.forEach((e, i) => {
    const day = fmtDay(e.at, locale);
    if (day !== lastDay) items.push({ t: "sep", key: `d${i}`, day });
    lastDay = day;
    if (e.notice) { items.push({ t: "notice", key: `n${i}`, at: e.at, kinds: e.notice.kinds, times: e.notice.times }); return; }
    const m = e.msg!;
    if (m.sender_type === "system") { items.push({ t: "sys", key: m.id, msg: m }); return; }
    if (m.kind === "note") { items.push({ t: "memo", key: m.id, msg: m }); return; }
    const auto = m.sender_type === "bot";
    const me = m.sender_type === "operator" || auto;
    // AI 답장과 API 로 보낸 답장은 사람 답장과 묶지 않는다(이름 칩과 아래 줄이 다르다)
    const sid = auto ? "bot" : me ? `${m.sender_account_id ?? ""}|${m.ai ? `ai:${m.sender_view?.name ?? ""}` : ""}|${m.sender_token_name ?? ""}` : "";
    const prev = items[items.length - 1];
    const last = prev?.t === "group" ? prev.msgs[prev.msgs.length - 1] : null;
    if (prev?.t === "group" && last && prev.me === me && prev.who === sid && new Date(m.created_at).getTime() - new Date(last.created_at).getTime() <= 5 * 60_000) prev.msgs.push(m);
    else items.push({ t: "group", key: m.rk, me, who: sid, msgs: [m] });
  });
  // 읽음: 마지막 공개 메시지가 상담원 것일 때, 그 묶음 아래에만 보인다. 바로 뒤에 알림 줄이 있으면 그 줄에 합치고, 없으면 '고객이 읽음' 줄을 따로 둔다
  const lastMsg = [...rows].reverse().find((m) => m.kind !== "note" && m.sender_type !== "system");
  const readAt = lastMsg && lastMsg.sender_type === "operator" && !lastMsg.item ? (detail.contactReads ?? []).find((r) => r > lastMsg.created_at) : undefined;
  if (readAt) {
    let at = items.length;
    while (at > 0 && items[at - 1].t === "notice") at--;
    const gi = at - 1;
    if (gi >= 0 && items[gi].t === "group") {
      const nt = items[at];
      if (nt && nt.t === "notice") nt.read = true; // 알림 줄이 여럿이면 같은 답장 뒤 첫 줄
      else items.push({ t: "read", key: "read", at: readAt });
    }
  }

  return (
    <section className="q-conv" aria-label={t("console.conversation.label")}>
      <header className="q-conv-head">
        <Link href={backHref} className="q-back" aria-label={t("console.conversation.back")}><Icon name="chevronLeft" /></Link>
        {(() => {
          const body = (nm: React.ReactNode) => (<>
            <h2>{nm}</h2>
            {formUnverified && <span className="q-chip">{t("console.conversation.emailUnverified")}</span>}
            {verified && <span className="q-chip success dot">{verified.kind === "email" ? t("console.conversation.emailVerified") : t("console.conversation.mobileVerified")}</span>}
            {c.status === "snoozed" && <span className="q-chip dot">{t("console.conversation.snoozedUntil", { date: fmtFull(c.snoozed_until, locale) })}</span>}
            {c.status === "closed" && <span className="q-chip dot">{t("console.common.status.closed")}</span>}
          </>);
          return (<>
            <Link href={infoHref} className="q-conv-title q-conv-link" aria-label={t("console.conversation.viewCustomer", { name: who })}>{body(who)}<Icon name="chevronRight" /></Link>
            <div className="q-conv-title q-conv-plain">{body(detail.contact ? <ContactLink ws={ws} id={c.contact_id} locale={locale}>{who}</ContactLink> : who)}</div>
          </>);
        })()}
        <span className="acts">
          <Popover className="q-menu" summary={<summary className="q-asg" role="button" aria-haspopup="listbox" aria-disabled={!perms.assign || acting} aria-busy={acting && actKey === "assign"}
            aria-label={t("console.conversation.assigneeChange", { name: cur ? cur.name ?? cur.email : t("console.common.unassigned") })}
            onClick={(e) => { if (!perms.assign || acting) e.preventDefault(); }}>
            {cur ? <Avatar who={cur} label={cur.name ?? cur.email} /> : <span className="q-av" aria-hidden="true" />}
            <span>{cur ? cur.name ?? cur.email : t("console.common.unassigned")}</span><Icon name="chevronDown" /></summary>}>
            <div className="q-pop" role="listbox">
              <button type="button" role="option" aria-selected={!c.assignee_account_id} className="q-pop-item asg" onClick={() => act("assign", "assign", { assignee: null })}>{t("console.common.unassigned")}</button>
              {members.map((m) => (
                <button key={m.id} type="button" role="option" aria-selected={m.id === c.assignee_account_id} className="q-pop-item asg" onClick={() => act("assign", "assign", { assignee: m.id })}>
                  <Avatar who={m} label={m.name ?? m.email} /><span>{t(m.id === me ? "console.conversation.assigneeOptionMe" : "console.conversation.assigneeOption", { name: m.name ?? m.email })}</span>
                </button>
              ))}
            </div>
          </Popover>
          {perms.status && c.status !== "closed" && (
            <Popover className="q-menu" summary={<summary className="q-btn outline" aria-busy={acting && actKey === "snooze"}>{t("console.conversation.snooze")}<Icon name="chevronDown" /></summary>}>
              <div className="q-pop">
                {SNOOZE.map(([key, h]) => <button key={key} className="q-pop-item" onClick={() => act("snooze", "status", { status: "snoozed", until: snoozeUntil(h) })}>{t(key)}</button>)}
              </div>
            </Popover>
          )}
          {perms.status && (c.status === "closed"
            ? <button className="q-btn outline" disabled={acting} aria-busy={acting && actKey === "open"} onClick={() => act("open", "status", { status: "open" })}>{t("console.conversation.reopen")}</button>
            : <button className="q-btn outline destructive" disabled={acting} aria-busy={acting && actKey === "closed"} onClick={() => act("closed", "status", { status: "closed" })}>{t("console.conversation.close")}</button>)}
        </span>
        {others.length > 0 && <p className="sub">{trn(locale, "console.conversation.viewers", others.length, { names: others.map(nameOf).join(", ") })}</p>}
      </header>

      <div className="q-thread" ref={stick.ref}>
        {!c.has_full_history && <p className="q-note">{t("console.conversation.noEarlierMessages")}</p>}
        {(c as { import_id?: string | null }).import_id && <div className="q-marker sep">{t("import.marker")}</div>}
        {detail.formCard && (() => { const fc = detail.formCard; return (
          <div className="q-msg">
            <Avatar who={detail.contact ?? {}} label={who} />
            <div className="q-msg-body form">
              <div className="q-msg-meta"><b>{detail.contact ? <ContactLink ws={ws} id={c.contact_id} locale={locale}>{who}</ContactLink> : who}</b>{fc.at && <time dateTime={fc.at} title={fmtFull(fc.at, locale)}>{fmtTime(fc.at, locale)}</time>}{site && <span>· {site}</span>}</div>
              <section className="q-formcard" aria-label={t("console.form.card.label", { title: fc.title })}>
                <header className="q-formcard-h"><Icon name="form" /><span><b>{fc.title}</b> {t("console.form.card.head")}</span></header>
                <dl>{fc.rows.map((r, i) => <Fragment key={i}><dt className={r.hidden ? "hid" : undefined}>{r.label}</dt><dd className={r.hidden ? "hid" : i === fc.rows.length - 1 ? "clamp2" : undefined}>{r.value}</dd></Fragment>)}</dl>
                <footer className="q-formcard-f"><span>{t("console.form.card.count", { total: fc.total, shown: fc.rows.length })}</span><a href={fc.href} target="_blank" rel="noopener noreferrer">{t("console.form.card.all")}<Icon name="arrowUpRight" /></a></footer>
              </section>
            </div>
          </div>
        ); })()}
        {items.map((it) => {
          if (it.t === "sep") return <div key={it.key} className="q-marker sep">{it.day}</div>;
          if (it.t === "notice") {
            const names = it.kinds.map((k) => t(`console.conversation.noticeKind.${NOTICE_KIND[k] ?? "email"}`)).join(", ");
            const icon = it.kinds.length > 1 ? (it.read ? "bellCheck" : "bell") : (it.read ? "mailCheck" : "mail");
            const tip = it.times.length > 1 ? it.times.map((x) => `${t(`console.conversation.noticeKind.${NOTICE_KIND[x.kind] ?? "email"}`)} ${fmtTime(x.at, locale)}`).join(", ") : fmtFull(it.at, locale);
            return <div key={it.key} className="q-marker"><Icon name={icon} />{t("console.conversation.noticeSent", { kind: names })} · <time dateTime={it.at} title={tip}>{fmtTime(it.at, locale)}</time>{it.read && <> · {t("console.conversation.noticeRead")}</>}</div>;
          }
          if (it.t === "read") return <div key={it.key} className="q-marker"><Icon name="check" />{t("console.conversation.contactRead")} · <time dateTime={it.at} title={fmtFull(it.at, locale)}>{fmtTime(it.at, locale)}</time></div>;
          if (it.t === "sys") return <div key={it.key} className="q-sys"><b>{t("console.conversation.migrationRecord")}</b><span>{it.msg.body.trim()}</span></div>;
          if (it.t === "memo") return (
            <section key={it.key} className="q-memo" aria-label={t("console.compose.internalNote")}>
              <span className="q-memo-head"><Icon name="lock" />{t("console.conversation.noteHeader", { name: nameOf(it.msg.sender_account_id) })} <time dateTime={it.msg.created_at}>{fmtTime(it.msg.created_at, locale)}</time></span>
              <p>{it.msg.body}</p>
            </section>
          );
          const first = it.msgs[0];
          const op = it.me;
          const auto = it.who === "bot";
          const qi = it.msgs.flatMap((m) => (m.item ? [m.item] : []));
          const waiting = qi.some((i) => i.status === "queued" || i.status === "sending");
          return (
            <div key={it.key} className={`q-msg${op ? " me" : ""}${auto ? " q-auto" : ""}${waiting ? " pending" : ""}${stick.fresh.has(it.key) ? " in" : ""}`}>
              {!op && <Avatar who={detail.contact ?? {}} label={who} />}
              <div className="q-msg-body">
                <div className="q-msg-meta">{auto ? <><b>{t("console.conversation.autoReply")}</b><span>{t("widget.chat.faqTag")}</span></> : op ? <Who id={`tt-${it.key}`} name={first.sender_view?.name ?? nameOf(first.sender_account_id)} tip={tipOf(first)} /> : <b>{detail.contact ? <ContactLink ws={ws} id={c.contact_id} locale={locale}>{who}</ContactLink> : who}</b>}{op && !auto && first.ai && <span className="q-ai">{t("common.aiReply")}</span>}<time dateTime={first.created_at} title={fmtFull(first.created_at, locale)}>{fmtTime(first.created_at, locale)}</time></div>
                <div className="q-bubbles">
                  {it.msgs.map((m) => { const fq = faqOf(m), lk = linkOf(m), imgs = imagesOf(m), files = filesOf(m); return <div key={m.rk} className="q-bubble" title={fmtFull(m.created_at, locale)}>{fq && !fq.a && <span className="q-faq-tag"><Icon name="circleHelp" />{t("widget.chat.faqTag")}</span>}{!bodyIsSummary(m) && linkify(m.body)}{lk && <LinkCard l={lk} p="q" />}{imgs.length > 0 && <div className="q-att-imgs">{imgs.map((a) => <button key={a.path} type="button" className="q-att-img" aria-label={t("console.att.open", { name: a.name })} onClick={(e) => setLb({ list: imgs, i: imgs.indexOf(a), from: e.currentTarget })}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={a.url} alt={a.name} width={a.width} height={a.height} loading="lazy" /></button>)}</div>}{files.map((a) => <a key={a.path} className="q-att-file" href={a.url} download={a.name} target="_blank" rel="noopener noreferrer"><b>{a.name}</b><small>{fmtSize(a.size)}</small></a>)}</div>; })}
                </div>
                {op && !auto && first.sender_token_name && <span className="q-msg-foot">{t("console.conversation.sentByToken", { name: first.sender_token_name })}</span>}
                {qi.map((i) => i.status === "failed"
                  ? <div key={i.key} className="q-fail" role="alert"><Icon name="alert" />{t("console.chat.sendFailed")} · <button type="button" onClick={() => q.retry(i.key)}>{t("console.chat.resend")}</button></div>
                  : i.slow && i.status === "sending" ? <div key={i.key} className="q-msg-foot">{t("common.sending")}</div> : null)}
              </div>
            </div>
          );
        })}
        {customerTyping && <TypingBubble skin={{ wrap: "q-msg in", body: "q-msg-body", meta: "q-msg-meta", dots: "q-typing", name: "b" }} label={t("console.chat.typingSr", { name: who })} name={who} avatar={<Avatar who={detail.contact ?? {}} label={who} />} />}
        {lb && <Lightbox lb={lb} onClose={() => setLb(null)} t={t} />}
      </div>

      {stick.more > 0 && <NewMessagesPill cls="q-newpill" label={t("console.chat.newMessages", { n: stick.more })} icon={<Icon name="chevronDown" />} onClick={stick.down} />}
      <div className="q-compose-wrap">
        {full.length > 0 && (
          <div className="q-note warn q-attachfull" role="alert">
            <Icon name="alert" />
            <div className="t"><b>{t("credit.attachFull.title")}</b>{t("credit.attachFull.body", { files: full.slice(0, 3).join(", ") + (full.length > 3 ? ` +${full.length - 3}` : "") })}</div>
            <a className="q-btn xs" href={`/console/${ws}/settings/plan?from=attach`}>{t("settings.app.term.upgrade")}</a>
            <button type="button" className="q-icon-btn" aria-label={t("limit.close")} onClick={() => setFull([])}><Icon name="x" /></button>
          </div>
        )}
        {coTyper && mode === "message" && (() => { const m = members.find((x) => x.id === coTyper.account_id); const n = m ? m.name ?? m.email : t("console.common.memberFallback"); return <p className="q-cotype" role="status">{m ? <Avatar who={m} label={n} /> : null}{t("console.compose.coTyping", { name: n })}</p>; })()}
        {perms.reply || perms.note ? (
          <>
          {c.status === "closed" && <p className="q-closed-note">{mode === "note" ? t("console.compose.closedNoteNote") : t("console.compose.closedNoteReply")}</p>}
          <div className={`q-compose${mode === "note" ? " note" : ""}${big ? " big" : ""}`}
            onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
            onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles([...e.dataTransfer.files]); } }}>
            <div className="q-tabrow">
              <div className="q-tabs" role="tablist" aria-label={t("console.compose.targetLabel")}>
                {perms.reply && <button type="button" role="tab" className="q-tab" aria-selected={mode === "message"} onClick={() => setMode("message")}>{t("console.compose.replyTab")}</button>}
                {perms.note && <button type="button" role="tab" className="q-tab" aria-selected={mode === "note"} onClick={() => setMode("note")}>{t("console.compose.internalNote")}</button>}
              </div>
              <button type="button" className="q-clip q-grow" aria-pressed={big} aria-label={t(big ? "console.compose.shrink" : "console.compose.grow")} title={t(big ? "console.compose.shrink" : "console.compose.grow")} onClick={() => { setBig(!big); taRef.current?.focus(); }}><Icon name={big ? "minimize" : "maximize"} /></button>
            </div>
            <label className="sr-only" htmlFor={`compose-${c.id}`}>{mode === "note" ? t("console.compose.internalNote") : t("console.compose.reply")}</label>
            <textarea ref={taRef} id={`compose-${c.id}`} rows={2} className={multi ? "multi" : undefined} value={text} maxLength={8000}
              placeholder={mode === "note" ? t("console.compose.notePlaceholder") : t("console.compose.replyPlaceholder", { name: who })}
              onChange={(e) => { setText(e.target.value); tsend.input(e.target.value); }}
              onPaste={(e) => { const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); addFiles(fs); } }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter") {
                  const ne = e.nativeEvent;
                  if (enterAction({ key: e.key, shift: e.shiftKey, ctrl: e.ctrlKey, meta: e.metaKey, composing: ne.isComposing }, multi, matchMedia("(max-width: 767px)").matches) === "send") { e.preventDefault(); send(); }
                }
                else if (e.key === "Escape") e.currentTarget.blur();
                else if (e.key === "Tab" && !e.shiftKey && perms.reply && perms.note) { e.preventDefault(); setMode(mode === "note" ? "message" : "note"); }
              }} />
            {pend.length > 0 && (
              <ul className="q-pend" aria-label={t("console.compose.attach")}>
                {pend.map((p) => (
                  <li key={p.id} className="q-pend-item">
                    <Icon name="file" /><span className="q-pend-name">{p.name}</span>
                    {!p.att && !p.error && <progress className="q-pend-bar" max={1} value={p.ratio} aria-label={t("console.compose.attachUploading")} />}
                    <button type="button" className="q-pend-x" aria-label={t("console.compose.attachRemove", { name: p.name })} onClick={() => setPend((l) => l.filter((x) => x.id !== p.id))}><Icon name="x" /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className="q-compose-foot">
              {err
                ? <span className="q-err" role="alert"><Icon name="alert" />{err}</span>
                : multi
                ? <span className="hint"><span className="q-mode">{t("console.compose.multiChip")}</span>{tjsx(t("console.compose.hintMulti"), { enter: <kbd className="q-kbd">Enter</kbd>, ctrl: <kbd className="q-kbd">Ctrl</kbd>, cmd: <kbd className="q-kbd">Cmd</kbd> })}</span>
                : <span className="hint">{tjsx(t("console.compose.hint"), { enter: <kbd className="q-kbd">Enter</kbd>, shift: <kbd className="q-kbd">Shift</kbd> })}{perms.reply && perms.note && <> · {tjsx(t("console.compose.hintSwitch"), { tab: <kbd className="q-kbd">Tab</kbd> })}</>}</span>}
              <input ref={fileRef} type="file" multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
              <button type="button" className="q-clip" aria-label={t("console.compose.attach")} title={t("console.compose.attach")} disabled={pend.length >= ATTACHMENT_LIMITS.maxPerMessage} onClick={() => fileRef.current?.click()}><Icon name="clip" /></button>
              <span className="q-tipwrap">
                {sendTip.tip && <span className="q-tip" role="status">{sendTip.tip}</span>}
                <button className="q-btn" disabled={sending} aria-disabled={!canSend || undefined} aria-busy={sending} onClick={send}>{sending ? t("common.sending") : mode === "note" ? t("console.compose.saveNote") : t("common.send")}</button>
              </span>
            </div>
          </div>
          </>
        ) : <p className="q-note">{t("console.compose.noPermission")}</p>}
      </div>
    </section>
  );
}
