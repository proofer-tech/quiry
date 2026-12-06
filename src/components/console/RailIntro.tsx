"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import type { IntroKind } from "@/lib/services";

// 두 콘솔이 서로를 알리는 첫 안내 말풍선(시안 ConsoleInboxFormIntro, FormListInboxIntro). 레일 아이콘(children)을 감싸 테두리와 말풍선을 붙인다.
// 계정마다 한 번: 기록은 서버(/api/account/intros)에 둔다. 767 이하, 계정 생성 당일 첫 방문, 다른 다이얼로그가 떠 있는 동안은 띄우지 않는다.
// ponytail: 첫 로그인 세션은 서버에 따로 두지 않고, 생성 당일 첫 방문을 localStorage 표시로 건너뛴다. 필요하면 세션 기록 컬럼을 추가
type Props = { kind: IntroKind; icon: string; title: string; body: string; ok: string; go: string; href: string; accent: string; before?: string[]; children: React.ReactNode };

export default function RailIntro({ kind, icon, title, body, ok, go, href, accent, before = [], children }: Props) {
  const [show, setShow] = useState(false);
  const done = useRef(false);

  const record = () => {
    if (done.current) return;
    done.current = true;
    setShow(false);
    fetch("/api/account/intros", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind }), keepalive: true }).catch(() => {});
  };

  useEffect(() => {
    let off = false, timer: ReturnType<typeof setInterval> | undefined;
    const mq = window.matchMedia("(min-width: 768px)");
    const other = () => !!document.querySelector('[role="dialog"]:not([data-q-intro]), dialog[open]');
    const tryShow = () => { if (!off && !done.current && mq.matches && !other()) { setShow(true); if (timer) clearInterval(timer); } };
    fetch("/api/account/intros").then((r) => (r.ok ? r.json() : null)).then((j: { seen: string[]; created_at: string | null; id?: string } | null) => {
      if (off || !j || j.seen.includes(kind)) return;
      if (before.some((k) => !j.seen.includes(k))) return; // 출시일이 이른 안 본 안내가 먼저 뜬다. 이 방문에서는 이어 뜨지 않는다
      const k = `q-intro-first:${j.created_at}`;
      if (j.created_at && new Date(j.created_at).toDateString() === new Date().toDateString() && !localStorage.getItem(k)) { localStorage.setItem(k, "1"); return; }
      tryShow();
      if (!off && !done.current) { timer = setInterval(tryShow, 1000); mq.addEventListener("change", tryShow); }
    }).catch(() => {});
    return () => { off = true; if (timer) clearInterval(timer); mq.removeEventListener("change", tryShow); };
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!show) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") record(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span className="q-intro" style={{ "--a": accent } as React.CSSProperties} onClickCapture={() => show && record()}>
      {children}
      {show && <span className="q-intro-ring" aria-hidden="true" />}
      {show && (
        <section className="q-intro-coach" role="dialog" data-q-intro aria-labelledby={`q-intro-${kind}`}>
          <div className="hd"><span className="tile" aria-hidden="true"><Icon name={icon} /></span><h3 id={`q-intro-${kind}`}>{title}</h3></div>
          <p>{body}</p>
          <div className="acts"><button type="button" className="b gh" onClick={record}>{ok}</button><a className="b pri" href={href} onClick={record}>{go}</a></div>
        </section>
      )}
    </span>
  );
}
