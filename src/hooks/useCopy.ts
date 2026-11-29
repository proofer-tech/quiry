"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// 클립보드 쓰기. 권한 거부나 미지원이면 false (예외를 던지지 않는다)
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

// 복사 후 ms 동안 copied 가 id 로 유지된다. 한 컴포넌트의 버튼 여러 개는 id 로 구분한다.
export function useCopy(ms = 1500) {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(async (text: string, id = "") => {
    if (!(await copyText(text))) return;
    setCopied(id);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), ms);
  }, [ms]);
  return { copied, copy };
}
