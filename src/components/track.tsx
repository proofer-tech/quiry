"use client";
import { track } from "@vercel/analytics";
import { useEffect } from "react";

// 퍼널 이벤트(Vercel Web Analytics). 랜딩, /login, 콘솔에서만 부른다. 위젯(/w/), w.js, 고객 앱(/c)에서는 부르지 않는다.
// 데이터에는 enum 값만 넣는다. 이메일, 이름, 워크스페이스 이름 같은 식별값 금지.
export type FunnelEvent =
  | { name: "cta_click"; cta: "start_free" | "contact_sales" | "refund"; spot: string }
  | { name: "prompt_copy"; spot: string }
  | { name: "signup_start" }
  // link 랜딩에서 바로 만들기 퍼널: 랜딩 입력, 로그인 화면, 로그인 완료(링크 목록 도착), 새 링크 창 열림, 만들기
  | { name: "link_onboard"; step: "landing_input" | "login_view" | "login_done" | "editor_open" | "create" };

export function trackEvent({ name, ...data }: FunnelEvent) {
  try { track(name, data); } catch { /* 측정 실패가 화면을 막지 않는다 */ }
}

/** 마운트될 때 한 번 */
export function TrackOnMount(e: FunnelEvent) {
  useEffect(() => { trackEvent(e); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** 서버 컴포넌트에서 쓰는 링크: 클릭하면 cta_click 한 번 */
export function CtaLink({ cta, spot, ...a }: { cta: "start_free" | "contact_sales"; spot: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...a} onClick={() => trackEvent({ name: "cta_click", cta, spot })} />;
}
