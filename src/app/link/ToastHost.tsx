"use client";
import { useEffect, useState } from "react";
import LkIcon from "./LkIcon";

// 짧은 알림. 레이아웃에 있어서 화면을 옮겨도(새 링크 → 상세) 그대로 보인다. toast(글) 로 띄운다
const EV = "lk-toast";
export function toast(text: string) { window.dispatchEvent(new CustomEvent(EV, { detail: text })); }

export default function ToastHost() {
  const [msg, setMsg] = useState<{ text: string; n: number } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setMsg((m) => ({ text: (e as CustomEvent<string>).detail, n: (m?.n ?? 0) + 1 }));
    window.addEventListener(EV, on);
    return () => window.removeEventListener(EV, on);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 3200);
    return () => clearTimeout(id);
  }, [msg]);
  return <div aria-live="polite" role="status">{msg && <div className="lk-toast" key={msg.n}><LkIcon name="check" />{msg.text}</div>}</div>;
}

// 글 복사. 막히면 false
export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
