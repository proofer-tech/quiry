"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t, tn, type Locale } from "@/lib/i18n";
import type { ContactCard } from "@/lib/console-data";
import Avatar from "./Avatar";
import Icon from "./Icon";
import { consoleApi } from "./api";
import { fmtShort } from "./fmt";

// 콘솔 어디서든 쓰는 고객 이름 링크. 누르면 고객 상세, 0.4초 올려 두거나 키보드 초점이 가면 요약 카드가 뜬다.
// 카드 데이터는 올렸을 때 한 번만 불러오고 같은 고객은 화면 안에서 다시 쓴다. 마우스가 없는 기기(hover: none)는 카드 없이 바로 이동한다.
// ponytail: 모듈 캐시라 새로 고침 전까지 유지된다. 실시간 갱신이 필요해지면 만료 시각을 둔다
const cache = new Map<string, Promise<ContactCard>>();
const load = (ws: string, id: string) => {
  const k = `${ws}:${id}`;
  let p = cache.get(k);
  if (!p) { p = consoleApi<ContactCard>(ws, "contact-card", { id }); p.catch(() => cache.delete(k)); cache.set(k, p); }
  return p;
};
const STATUS: Record<string, string> = { open: "console.common.status.open", snoozed: "console.common.status.snoozed", closed: "console.common.status.closed" };
const W = 320;

export default function ContactLink({ ws, id, locale, children, className, bare, origin }: { ws: string; id: string; locale: Locale; children: ReactNode; className?: string; bare?: boolean; origin?: string }) {
  const anchor = useRef<HTMLAnchorElement & HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const [card, setCard] = useState<ContactCard | "error" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cardId = useId();
  const href = `${origin ?? ""}/console/${ws}/contacts/${id}`; // origin: quiry 폼 호스트에서는 quiry.me 를 넘긴다

  const close = useCallback(() => { clearTimeout(timer.current); setPos(null); }, []);
  const show = useCallback(() => {
    const a = anchor.current;
    if (!a || !window.matchMedia("(hover: hover)").matches) return;
    const r = a.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
    // 화면 끝에서는 위로 뒤집는다(카드 높이 약 220)
    const up = r.bottom + 236 > window.innerHeight && r.top > 236;
    setPos({ left, top: up ? r.top - 6 : r.bottom + 6, up });
    load(ws, id).then(setCard, () => setCard("error"));
  }, [ws, id]);
  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };

  useEffect(() => {
    if (!pos) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [pos, close]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const hold = () => clearTimeout(timer.current);
  const leave = () => later(close, 150);
  return (
    <>
      {/* bare: 행 전체가 이미 고객 상세 링크인 곳(고객 목록). 링크 안에 링크를 넣지 않으려고 카드만 붙인다 */}
      {bare
        ? <span ref={anchor} className={className} onMouseEnter={() => later(show, 400)} onMouseLeave={leave}>{children}</span>
        : <Link ref={anchor} href={href} className={`q-clink${className ? ` ${className}` : ""}`} aria-describedby={pos ? cardId : undefined}
          onMouseEnter={() => later(show, 400)} onMouseLeave={leave} onFocus={show} onBlur={leave}>{children}</Link>}
      {pos && createPortal(
        <div id={cardId} role="tooltip" className="q-ccard" style={{ left: pos.left, top: pos.top, width: W, transform: pos.up ? "translateY(-100%)" : undefined }} onMouseEnter={hold} onMouseLeave={leave}>
          {card === null ? <p className="q-muted">{t(locale, "console.contactCard.loading")}</p>
            : card === "error" ? <p className="q-muted">{t(locale, "console.contactCard.failed")}</p>
            : card.locked ? <p className="q-cc-lock"><Icon name="lock" />{t(locale, "console.contactCard.locked")}</p>
            : (
              <>
                <div className="q-cc-head">
                  <Avatar who={card.avatar} label={card.label} size="lg" />
                  <div className="q-cc-id">
                    <Link href={href} className="q-clink q-cc-name">{card.label}</Link>
                    {card.email?.verified && <span className="q-cc-ok">{t(locale, "console.conversation.emailVerified")}</span>}
                  </div>
                </div>
                <dl className="q-cc-dl">
                  {card.email && <><dt>{t(locale, "console.contactCard.email")}</dt><dd>{card.email.display}</dd></>}
                  {card.sites.length > 0 && <><dt>{t(locale, "console.contactCard.site")}</dt><dd>{card.sites.join(", ")}</dd></>}
                  {card.count > 0 && card.first_at && <><dt>{t(locale, "console.contactCard.inquiries")}</dt><dd>{tn(locale, "console.contactCard.summary", card.count, { date: fmtShort(card.first_at, locale) })}</dd></>}
                </dl>
                {card.last && (
                  <p className="q-cc-last">
                    <small>{t(locale, "console.contactCard.recent")} · {t(locale, STATUS[card.last.status] ?? STATUS.open)} · {fmtShort(card.last.at, locale)}</small>
                    {card.last.preview && <span>{card.last.preview}</span>}
                  </p>
                )}
              </>
            )}
          {card !== "error" && card !== null && <Link href={href} className="q-cc-go">{t(locale, "console.contactCard.view")}<Icon name="chevronRight" /></Link>}
        </div>, document.body)}
    </>
  );
}
