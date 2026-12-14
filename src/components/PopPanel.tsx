"use client";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useEscape } from "@/hooks/useEscape";
import "./pop-panel.css";

// 공용 팝오버 패널(시안 CmpPopover, PopoverVariants). 변형: menu(목록), form(머리, 닫기, 레이블 72px 행), split(왼쪽 목록 200 + 오른쪽 + 아래 줄), tip(어두운 설명), bar(어두운 도구 막대).
// tip 과 bar 는 말풍선과 도구 막대라 Esc, 바깥 누름, 초점 이동을 하지 않는다(보이고 사라지는 것은 부르는 쪽이 정한다).
// ponytail: CSS 로만 여닫는 설명(.q-tip 등)과 details 팝오버(console/Popover.tsx)는 이 컴포넌트가 아니라 같은 규칙의 CSS 로 맞췄다.
// 열고 닫는 상태는 부르는 쪽이 들고, 이 패널은 Esc 와 바깥 누름에 onClose 를 부르고 초점을 트리거로 돌린다.
// 위치: style 을 주면 그대로 쓰고(슬래시 메뉴처럼 부르는 쪽이 잰 자리), 없으면 부모 아래 6px. 아래 공간이 모자라고 위가 넉넉하면 위로 띄운다.
export default function PopPanel({ kind, label, title, closeLabel, onClose, trigger, style, className, role, children }: {
  kind: "menu" | "form" | "split" | "tip" | "bar"; label: string; title?: string; closeLabel?: string; onClose: () => void;
  trigger?: () => HTMLElement | null; style?: CSSProperties; className?: string; role?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);
  const close = (refocus: boolean) => { onClose(); if (refocus) trigger?.()?.focus(); };
  const live = kind !== "tip" && kind !== "bar";
  useEscape((e) => { e.preventDefault(); close(true); }, live);
  useLayoutEffect(() => {
    if (!live) return;
    const el = ref.current!;
    if (!style) { const r = el.getBoundingClientRect(), p = el.parentElement!.getBoundingClientRect(); if (r.bottom > window.innerHeight && p.top - r.height - 6 > 0) setUp(true); }
    // 바깥 누름: 트리거를 누른 것은 트리거가 스스로 여닫는다
    const down = (e: PointerEvent) => { const t = e.target as Node; if (!el.contains(t) && !trigger?.()?.contains(t)) close(false); };
    document.addEventListener("pointerdown", down);
    if (kind === "form") el.querySelector<HTMLElement>("input,select,textarea")?.focus();
    return () => document.removeEventListener("pointerdown", down);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className={`q-pp ${kind}${up ? " up" : ""}${className ? ` ${className}` : ""}`} role={role ?? (kind === "menu" ? "menu" : kind === "tip" ? "tooltip" : kind === "bar" ? "toolbar" : "dialog")} aria-label={label} style={style}>
      {kind === "form" && title !== undefined && (
        <div className="q-pp-hd">{title}<button type="button" className="q-pp-x" aria-label={closeLabel} onClick={() => close(true)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button></div>
      )}
      {children}
    </div>
  );
}
