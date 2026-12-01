"use client";

import { useTypingPeers } from "@/lib/chat/chat";

// 목록 미리보기: 그 대화의 고객이 입력 중이면 "입력 중...", 끝나면 원래 미리보기
export default function TypingPreview({ conv, text, label }: { conv: string; text: string; label: string }) {
  const typing = useTypingPeers((e) => e.who === "contact" && e.conversation_id === conv).length > 0;
  return <span className={typing ? "typing" : undefined}>{typing ? label : text}</span>;
}
