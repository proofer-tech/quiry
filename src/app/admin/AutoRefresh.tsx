"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// 외부 알림이 없으므로 관리 페이지를 열어 두면 주기적으로 새로 읽고 탭 제목에 안 읽은 수를 띄운다.
export default function AutoRefresh({ unread, every = 20000 }: { unread: number; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) quiry 관리` : "quiry 관리";
  }, [unread]);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, every);
    const onVis = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [router, every]);
  return null;
}
