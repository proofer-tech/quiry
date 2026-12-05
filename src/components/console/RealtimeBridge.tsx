"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { takeTyping } from "@/lib/chat/chat";
import { useDebounce } from "@/hooks/useTimeout";
import { browserSupabase } from "@/lib/supabase-browser";
import { withUnread } from "./unread-title";

// 운영자 실시간: 비공개 채널 op:<workspace_id> 의 이벤트가 오면 서버 화면을 다시 그린다(폴링 없음).
// 같은 이벤트가 몰려 오면 300ms 로 묶는다. 다른 콘솔 컴포넌트는 window 의 "quiry:event" 로 원본 이벤트를 받는다.
export default function RealtimeBridge({ url, pk, workspaceId, unread }: { url: string; pk: string; workspaceId: string; unread: number }) {
  const router = useRouter();
  const refresh = useDebounce(() => router.refresh(), 300);

  // 안 읽은 수는 제목 앞 '(N) ' 접두로만 붙인다. 화면 이동으로 Next 가 제목을 새로 쓰면 접두를 다시 붙인다
  useEffect(() => {
    const apply = () => { const next = withUnread(document.title, unread); if (next !== document.title) document.title = next; };
    apply();
    const el = document.querySelector("title");
    if (!el) return;
    const mo = new MutationObserver(apply);
    mo.observe(el, { childList: true, characterData: true, subtree: true });
    return () => { mo.disconnect(); document.title = withUnread(document.title, 0); };
  }, [unread]);

  useEffect(() => {
    const sb = browserSupabase(url, pk);
    let alive = true;
    let channel: ReturnType<typeof sb.channel> | null = null;
    (async () => {
      const { data } = await sb.auth.getSession();
      if (!alive || !data.session) return;
      await sb.realtime.setAuth(data.session.access_token);
      channel = sb.channel(`op:${workspaceId}`, { config: { private: true } })
        .on("broadcast", { event: "*" }, (m) => {
          if (takeTyping(m)) return; // 입력 중 신호는 화면을 다시 그리지 않는다
          window.dispatchEvent(new CustomEvent("quiry:event", { detail: m.payload }));
          refresh();
        })
        .subscribe();
    })();
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => { if (s?.access_token) sb.realtime.setAuth(s.access_token); });
    const onVis = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      if (channel) sb.removeChannel(channel);
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [url, pk, workspaceId, router]);

  return null;
}
