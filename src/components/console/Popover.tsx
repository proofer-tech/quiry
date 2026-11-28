"use client";

import { useEffect, useRef, type ReactNode } from "react";

// details 기반 팝오버: 바깥 누름, Esc, 내부 버튼 실행 뒤 닫히고 다른 팝오버가 열리면 닫힌다.
export function Popover({ className, summary, children }: { className: string; summary: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const close = () => { el.open = false; };
    const down = (e: Event) => { if (el.open && !el.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && el.open) { close(); el.querySelector("summary")?.focus(); }
    };
    const other = (e: Event) => { if (e.target !== el) close(); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    document.addEventListener("q-popover-open", other);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
      document.removeEventListener("q-popover-open", other);
    };
  }, []);
  return (
    <details
      ref={ref}
      className={className}
      onToggle={(e) => { if (e.currentTarget.open) e.currentTarget.dispatchEvent(new Event("q-popover-open", { bubbles: true })); }}
      onClick={(e) => { if ((e.target as HTMLElement).closest("button")) { const d = e.currentTarget; setTimeout(() => { d.open = false; }); } }}
    >
      {summary}
      {children}
    </details>
  );
}
