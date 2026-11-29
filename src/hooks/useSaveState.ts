"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { consoleApi } from "@/components/console/api";

export type SaveState = "idle" | "saving" | "saved" | "error";

// 설정 폼 공용 저장 상태. op 로 POST 하고 성공하면 saved + router.refresh, 실패하면 error. 성공하면 응답을, 실패하면 undefined 를 돌려준다.
export function useSaveState(ws: string, op: string) {
  const router = useRouter();
  const [state, setState] = useState<SaveState>("idle");
  const save = async <T = unknown>(body: Record<string, unknown>, onOk?: (r: T) => void): Promise<T | undefined> => {
    setState("saving");
    try {
      const r = await consoleApi<T>(ws, op, body);
      onOk?.(r);
      setState("saved"); router.refresh();
      return r;
    } catch { setState("error"); return undefined; }
  };
  return { state, save, reset: () => setState("idle") };
}
