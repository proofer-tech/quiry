"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { consoleApi } from "@/components/console/api";

// 콘솔 쓰기 버튼 공용: pending + 오류 문구 + (선택) router.refresh.
// run(task): task 가 던진 오류의 message 가 error 가 된다. fail 을 주면 고정 문구로 바꾼다.
// call(ws, op, body): consoleApi 호출을 run 으로 감싼 단축형.
type Opts = { refresh?: boolean; fail?: string; onDone?: () => void; onError?: (e: Error) => void };

export function useConsoleAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (task: () => Promise<unknown>, o: Opts = {}) => start(async () => {
    setError(null);
    try { await task(); o.onDone?.(); if (o.refresh) router.refresh(); } catch (e) { setError(o.fail ?? (e as Error).message); o.onError?.(e as Error); }
  });
  const call = (ws: string, op: string, body: Record<string, unknown>, o?: Opts) => run(() => consoleApi(ws, op, body), o);

  return { pending, error, clear: () => setError(null), run, call };
}
