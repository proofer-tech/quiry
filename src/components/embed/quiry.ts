"use client";

type QuiryApi = { q?: unknown[][]; destroy?: () => void; theme?: (t: unknown) => void; open?: (o?: { spot?: string; message?: string }) => void; close?: () => void; isOpen?: () => boolean; onUnread?: (cb: (n: number) => void) => void; [k: string]: unknown };
type Win = Window & { Quiry?: QuiryApi };

// quiry 로더(w.js)를 이 페이지에 붙인다. 한 페이지에 위젯은 하나라 붙이기 전에 있던 위젯을 뗀다.
export function mountQuiry(attrs: Record<string, string>) {
  const w = window as Win;
  w.Quiry?.destroy?.();
  delete w.Quiry;
  const stub: QuiryApi = { q: [] };
  ["open", "close", "identify", "onReady", "onError", "onUnread", "theme"].forEach((m) => {
    stub[m] = (...args: unknown[]) => { stub.q!.push([m, args]); };
  });
  w.Quiry = stub;
  const s = document.createElement("script");
  s.src = "/w.js";
  s.async = true;
  Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
  document.body.appendChild(s);
  return () => {
    (window as Win).Quiry?.destroy?.();
    delete (window as Win).Quiry;
    s.remove();
  };
}

export function quiry() {
  return (window as Win).Quiry;
}
