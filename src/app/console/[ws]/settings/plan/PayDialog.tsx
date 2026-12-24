"use client";

import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from "react";
import { useEscape } from "@/hooks/useEscape";
import { t, type Locale } from "@/lib/i18n";
import Icon from "@/components/console/Icon";

// 요금제 화면의 결제 확인 팝업 하나. 충전, Business+ 시작, 자동 충전, 카드 등록과 변경, 해지, 카드 삭제가 모두 이 껍데기를 쓴다.
// 열면 첫 입력칸(없으면 닫기)으로 포커스가 가고, Tab 은 팝업 안에서만 돌며, 닫으면 열었던 버튼으로 돌아간다. busy 중에는 닫히지 않는다.
const FOCUSABLE = "button:not([disabled]),input:not([disabled]),a[href]";
export default function PayDialog({ locale, title, busy = false, onClose, err, acts, children }: { locale: Locale; title: string; busy?: boolean; onClose: () => void; err?: string; acts: ReactNode; children: ReactNode }) {
  const id = useId();
  const box = useRef<HTMLElement>(null);
  const close = () => { if (!busy) onClose(); };
  useEscape(close);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    (el?.querySelector<HTMLElement>("input:not([type=checkbox]):not([type=radio]):not([disabled])") ?? el?.querySelector<HTMLElement>(".q-icon-btn"))?.focus();
    const keep = (e: FocusEvent) => { if (el && e.target instanceof Node && !el.contains(e.target)) el.querySelector<HTMLElement>(FOCUSABLE)?.focus(); };
    document.addEventListener("focusin", keep);
    return () => { document.removeEventListener("focusin", keep); opener?.focus?.(); };
  }, []);
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const l = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (!l.length) return;
    const a = document.activeElement, first = l[0], last = l[l.length - 1];
    if (e.shiftKey && (a === first || !box.current?.contains(a))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (a === last || !box.current?.contains(a))) { e.preventDefault(); first.focus(); }
  };
  return (
    <>
      <div className="q-scrim" onClick={close} aria-hidden="true" />
      <section ref={box} className="q-dialog q-pd" role="dialog" aria-modal="true" aria-labelledby={id} onKeyDown={trap}>
        <span className="q-dialog-grab" aria-hidden="true" />
        <header className="q-dialog-head"><h2 id={id}>{title}</h2><button type="button" className="q-icon-btn" aria-label={t(locale, "common.close")} disabled={busy} onClick={close}><Icon name="x" /></button></header>
        {children}
        {err && <p className="q-pd-err" role="alert">{err}</p>}
        <div className="q-pd-acts">{acts}</div>
      </section>
    </>
  );
}

// 왼쪽 이름, 오른쪽 값. total 은 구분선 아래 굵게 보이고, note 는 그 값 뒤에 작게 붙는다.
export function PaySum({ rows, total }: { rows: [string, string][]; total?: [string, string, string?] }) {
  return (
    <dl className="q-pd-sum q-num">
      {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      {total && <div className="total"><dt>{total[0]}</dt><dd>{total[1]}{total[2] && <small>{total[2]}</small>}</dd></div>}
    </dl>
  );
}

export function PayField({ label, hint, ...p }: { label: string; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="q-field">
      <label className="lbl" htmlFor={id}>{label}</label>
      <input className="q-input" id={id} aria-describedby={hint ? `${id}h` : undefined} {...p} />
      {hint && <small className="q-field-desc" id={`${id}h`}>{hint}</small>}
    </div>
  );
}

export function PayCheck({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <label className="q-pd-ck"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>;
}
