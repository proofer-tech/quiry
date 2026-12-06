"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";

export type NewItem = { id: string; href: string; name: string; initial: string; tone: string; favicon: string | null; open: boolean; recent: boolean };

// "어디에 문의할까요?" 바닥 시트. 어느 "새 문의" 버튼에서든 <NewInquiry> 로 쓴다(trigger 가 버튼 내용).
// defaultOpen 이면 처음부터 열려 있고(/c/new) 닫으면 문의함(/c)으로 간다.
export default function NewInquiry({ L, items, trigger, className, defaultOpen }: { L: Locale; items: NewItem[]; trigger?: React.ReactNode; className?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [dy, setDy] = useState(0);
  const btn = useRef<HTMLButtonElement>(null), sheet = useRef<HTMLDivElement>(null), y0 = useRef<number | null>(null);
  const router = useRouter();
  const close = () => { setOpen(false); setDy(0); if (defaultOpen) router.replace("/c"); else btn.current?.focus(); };
  useEffect(() => { if (open) sheet.current?.focus(); }, [open]);
  const T = (k: string) => t(L, k);
  const row = (i: NewItem, dim: boolean) => (
    <li key={i.id}>
      <Link className="qw-nrow" href={i.href} style={dim ? { opacity: 0.55 } : undefined}>
        <span className={`qw-clogo${i.favicon ? " has-img" : ""}`} aria-hidden="true" style={i.favicon ? undefined : { background: i.tone }}>{i.favicon ? <img src={i.favicon} alt="" /> : i.initial}</span>
        <span className="body"><b>{i.name}</b><span className="state">{T(i.open ? "app.new.open" : "app.new.closed")}</span></span>
      </Link>
    </li>
  );
  const recent = items.filter((i) => i.recent), old = items.filter((i) => !i.recent);
  return (
    <>
      {trigger && <button ref={btn} type="button" className={className} onClick={() => setOpen(true)}>{trigger}</button>}
      {open && (
        <div className="qw-scrim" onClick={close}>
          <div ref={sheet} className="qw-sheet" role="dialog" aria-modal="true" aria-labelledby="qw-new-t" tabIndex={-1}
            style={dy ? { transform: `translateY(${dy}px)`, transition: "none" } : undefined}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") return close();
              if (e.key !== "Tab" || !sheet.current) return;
              const f = [...sheet.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled])")];
              if (!f.length) return;
              const first = f[0], last = f[f.length - 1], a = document.activeElement;
              if (e.shiftKey && (a === first || a === sheet.current)) { e.preventDefault(); last.focus(); }
              else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
            }}
            onTouchStart={(e) => { y0.current = e.touches[0].clientY; }}
            onTouchMove={(e) => { if (y0.current !== null && sheet.current && sheet.current.scrollTop <= 0) setDy(Math.max(0, e.touches[0].clientY - y0.current)); }}
            onTouchEnd={() => { y0.current = null; if (dy > 80) close(); else setDy(0); }}>
            <div className="qw-grab" aria-hidden="true" />
            <div className="qw-sheet-head">
              <h2 id="qw-new-t">{T("app.new.title")}</h2>
              <button type="button" className="qw-link" onClick={close}>{T("app.new.close")}</button>
            </div>
            {recent.length > 0 && <section aria-label={T("app.new.recent")}><h3>{T("app.new.recent")}</h3><ul>{recent.map((i) => row(i, false))}</ul></section>}
            {old.length > 0 && <section aria-label={T("app.new.old")}><h3>{T("app.new.old")}</h3><ul>{old.map((i) => row(i, true))}</ul></section>}
            <p className="qw-note">{T("app.new.note")}</p>
          </div>
        </div>
      )}
    </>
  );
}
