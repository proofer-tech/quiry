"use client";
import { useEffect, useRef } from "react";

// Escape 키를 누르면 fn 을 부른다. enabled 가 false 이면 리스너를 달지 않는다. fn 은 항상 최신 것이 불린다.
export function useEscape(fn: (e: KeyboardEvent) => void, enabled = true, on: "document" | "window" = "document") {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!enabled) return;
    const target: Document | Window = on === "window" ? window : document;
    const h = (e: Event) => { if ((e as KeyboardEvent).key === "Escape") ref.current(e as KeyboardEvent); };
    target.addEventListener("keydown", h);
    return () => target.removeEventListener("keydown", h);
  }, [enabled, on]);
}
