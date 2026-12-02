"use client";

import { useEffect, useState } from "react";
import { quiry } from "@/components/embed/quiry";
import Icon from "./Icon";

// 프루퍼에 문의하기: 콘솔에서는 떠 있는 위젯을 숨기므로 이 버튼이 같은 위젯을 열고 닫는다.
// 안 읽은 프루퍼 답장은 SiteWidget 이 내보내는 "quiry:unread" 이벤트로 받아 받은 문의와 같은 점으로 보인다.
export default function ConsoleHelpButton({ label, unreadLabel, spot, className, text }: { label: string; unreadLabel: string; spot: string; className: string; text?: boolean }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const on = (e: Event) => setUnread((e as CustomEvent<number>).detail || 0);
    window.addEventListener("quiry:unread", on);
    return () => window.removeEventListener("quiry:unread", on);
  }, []);
  const name = unread ? unreadLabel : label;
  return (
    <button type="button" className={className} title={name} aria-label={name} onClick={() => { const q = quiry(); if (q?.isOpen?.()) q.close?.(); else q?.open?.({ spot }); }}>
      <Icon name="help" />
      {text && <span>{label}</span>}
      {unread ? <span className="q-rail-dot" aria-hidden="true" /> : null}
    </button>
  );
}
