"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import AvatarStack, { type AvatarStackItem } from "@/components/AvatarStack";
import Icon from "./Icon";
import { consoleApi } from "./api";

const FIRST = 4, STEP = 10;

// 설문 응답 묶음 한 장. 접힌 상태는 머리 한 줄, 펼친 상태는 응답 행(서버가 그려서 children 으로 준다)을 보인다.
// 펼침은 설문마다 이 기기(localStorage)에 기억한다. ponytail: 서버는 처음에 접힌 채 그리고 마운트 뒤에 펼친다(깜빡임 한 번). 쿠키로 옮기면 없어진다.
export default function FormGroup({ ws, locale, formId, title, count, unread, when, assignee, avatars, avatarMore, ids, canClose, children }: {
  ws: string; locale: Locale; formId: string; title: string; count: number; unread: number; when: string; assignee: string;
  avatars: AvatarStackItem[]; avatarMore: number; ids: string[]; canClose: boolean; children: React.ReactNode[];
}) {
  const key = `q-fg-open:${ws}:${formId}`;
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(FIRST);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  useEffect(() => { try { if (localStorage.getItem(key) === "1") setOpen(true); } catch {} }, [key]);
  // 펼친 동안 ids 에 있는 응답은 전부 읽음으로 바꾼다(기존 단건 읽음 경로). 이미 부른 대화는 다시 부르지 않고, 접힌 동안은 부르지 않는다.
  const readDone = useRef(new Set<string>());
  useEffect(() => {
    if (!open) return;
    const todo = ids.filter((id) => !readDone.current.has(id));
    if (!todo.length) return;
    todo.forEach((id) => readDone.current.add(id));
    Promise.all(todo.map((id) => consoleApi(ws, "read", { conversation_id: id }).catch(() => { readDone.current.delete(id); }))).then(() => router.refresh());
  }, [open, ids, ws, router]);
  const toggle = () => { setOpen(!open); try { localStorage.setItem(key, open ? "0" : "1"); } catch {} };
  // 단건 종료 경로를 대화마다 부른다(권한과 사이트 범위는 서버가 대화마다 판정). ponytail: 100개를 넘으면 순차 호출이 느리다. 일괄 경로가 필요해지면 그때 만든다.
  const closeAll = () => start(async () => {
    setErr(null);
    try { for (const id of ids) await consoleApi(ws, "status", { conversation_id: id, status: "closed" }); } catch (e) { setErr((e as Error).message); }
    router.refresh();
  });
  const base = `https://form.quiry.me/${ws}/f/${formId}`;
  const formIcon = <Icon name="form" />;
  return (
    <div className={`q-fg${open ? " open" : ""}`} role="group" aria-label={t(locale, "console.inbox.groupLabel", { title, count })}>
      <div className="q-fg-card">
        <div className="q-fg-head">
          <span className="q-fg-ic" aria-hidden="true">{formIcon}</span>
          <span className="q-fg-body">
            <span className="q-fg-top">
              <span className="who">{title}</span>
              <a className="q-src-form q-fg-link" href={`${base}/responses`} aria-label={t(locale, "console.inbox.groupOpenForm", { title })} title={t(locale, "console.inbox.groupFormOpen")}>{formIcon}{t(locale, "console.inbox.formBadge")}<Icon name="arrowUpRight" /></a>
              <span className="when">{when}</span>
            </span>
            <span className="q-fg-mid">
              <span className="t">{t(locale, "console.inbox.groupSummary", { count })}</span>
              {unread > 0 && <span className="q-fg-n" role="img" aria-label={t(locale, "console.inbox.groupUnread", { count: unread })}>{unread}</span>}
            </span>
            <span className="q-fg-meta">
              <AvatarStack items={avatars} more={avatarMore} size="sm" label={t(locale, "console.inbox.groupAvatars", { count })} />
              <span style={{ whiteSpace: "nowrap" }}>{assignee}</span>
              <button type="button" className="q-fg-tgl" aria-expanded={open} onClick={toggle}>{t(locale, open ? "console.inbox.groupCollapse" : "console.inbox.groupExpand")}<Icon name={open ? "chevronUp" : "chevronDown"} /></button>
            </span>
          </span>
        </div>
        {open && <>
          <div className="q-fg-sub">{children.slice(0, shown)}</div>
          <div className="q-fg-more">
            {count > shown && children.length > shown ? <button type="button" className="q-fg-nmore" onClick={() => setShown(shown + STEP)}>{t(locale, "console.inbox.groupMore", { count: count - shown })}</button> : <span />}
            <span className="acts">
              <a className="form" href={`${base}/responses`}>{t(locale, "console.inbox.groupTable")}<Icon name="arrowUpRight" /></a>
              {canClose && <button type="button" className="q-fg-btn" disabled={pending} aria-busy={pending} onClick={closeAll}>{t(locale, "console.inbox.groupCloseAll")}</button>}
            </span>
          </div>
          {err && <p role="alert" className="q-fg-more">{err}</p>}
        </>}
      </div>
    </div>
  );
}

// 오늘 화면의 묶음 한 줄. 누르면 받은 문의 목록으로 가고, 그 설문 묶음은 목록 쪽 펼침 기억(q-fg-open)을 켜서 펼친 채 보인다.
export function FormGroupLink({ ws, formId, href, className, children }: { ws: string; formId: string; href: string; className?: string; children: React.ReactNode }) {
  return <Link className={className} href={href} onClick={() => { try { localStorage.setItem(`q-fg-open:${ws}:${formId}`, "1"); } catch {} }}>{children}</Link>;
}
