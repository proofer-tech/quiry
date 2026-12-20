"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { quiry } from "@/components/embed/quiry";
import { trackEvent } from "@/components/track";
import { t, type Locale } from "@/lib/i18n";
import Icon from "./Icon";

// Free 한도 Business 안내 팝업(시안 ConsoleInboxLocked, ConsoleContactsLocked, WorkspacePickLimit).
// 서버가 주소의 lock 값으로 띄운다: 잠긴 줄을 누르거나 잠긴 주소로 들어오면 열리고, 닫으면 closeHref(보던 화면)로 간다.
// "Business 도입 문의"는 랜딩과 같은 경로(프루퍼 quiry 위젯 open, spot 으로 어느 한도인지 남긴다).
export default function PartnerDialog({ locale, kind, n, note, closeHref, replace = true, login = false, planHref }: {
  locale: Locale; kind: "contacts" | "workspace" | "webhook"; n?: number; note?: "inbox" | "contacts"; closeHref: string; replace?: boolean; login?: boolean; planHref?: string; // planHref: planPath()로 만든 요금제 화면 주소(없으면 도입 문의만). 한도 안내에서 쓸 연결 지점 / login: 워크스페이스 선택 화면(콘솔 틀 밖)의 스타일
}) {
  const router = useRouter();
  const ref = useRef<HTMLElement>(null);
  const close = () => (replace ? router.replace(closeHref, { scroll: false }) : router.push(closeHref, { scroll: false }));
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("button.go")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  const spot = `free_limit_${kind}`;
  const title = t(locale, `limit.${kind}.title`);
  const body = t(locale, `limit.${kind}.body`, { n: String(n ?? 0) });
  // 콘솔 틀(console.css)과 선택 화면(login.css)은 클래스 이름이 달라 같은 구조에 이름만 바꿔 입힌다
  const c = login
    ? { scrim: "scrim", box: "dlg", head: "dlg-head", x: "dlg-x", list: "", cta: "btn go", later: "later", note: "" }
    : { scrim: "q-scrim", box: "q-dialog q-up", head: "q-dialog-head", x: "q-icon-btn", list: "q-up-list", cta: "q-btn block go", later: "q-up-later", note: "q-up-note" };
  return (
    <>
      <div className={c.scrim} aria-hidden="true" onClick={close} />
      <section ref={ref} className={c.box} role="dialog" aria-modal="true" aria-labelledby="up-title">
        {!login && <span className="q-dialog-grab" aria-hidden="true" />}
        <header className={c.head}><h2 id="up-title">{title}</h2><button type="button" className={c.x} aria-label={t(locale, "limit.close")} onClick={close}><Icon name="x" /></button></header>
        <p className={login ? undefined : "q-muted"} style={login ? undefined : { margin: 0 }}>{body}</p>
        <ul className={c.list || undefined}>
          {[1, 2, 3, 4].map((i) => <li key={i}><Icon name="check" />{t(locale, `limit.benefit${i}`)}</li>)}
        </ul>
        <div className={login ? undefined : "q-up-acts"} style={login ? { display: "contents" } : undefined}>
          <button type="button" className={c.cta} onClick={() => { trackEvent({ name: "cta_click", cta: "contact_sales", spot }); (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot }); }}>{t(locale, "limit.contacts.cta")}</button>
          {planHref && <a className={c.later} href={planHref}>{t(locale, "settings.app.term.upgrade")}</a>}
          <button type="button" className={c.later} onClick={close}>{t(locale, "limit.later")}</button>
        </div>
        {note && <p className={c.note || undefined}>{t(locale, note === "inbox" ? "limit.contacts.noteInbox" : "limit.contacts.noteContacts")}</p>}
      </section>
    </>
  );
}
