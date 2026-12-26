"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { mountQuiry, quiry } from "./quiry";
import { widgetMode, type WidgetMode } from "./widget-mode";

// 화면의 표시가 생기고 걷힌 것을 SiteWidget 에 알린다. 표시를 그리는 쪽이 둔다
export function ScreenMark() {
  useEffect(() => {
    const tell = () => window.dispatchEvent(new Event("quiry:screen"));
    tell();
    return () => { tell(); };
  }, []);
  return null;
}

// quiry 자체 사이트와 콘솔의 문의 위젯(프루퍼 워크스페이스의 quiry 위젯).
// 화면별 판정(붙이지 않음 / 런처 숨김 / 보임)은 widget-mode.ts 에 있다.
export default function SiteWidget() {
  const path = usePathname() ?? "/";
  // 아무것도 그리지 않으니 첫 렌더부터 호스트를 읽는다(effect 로 미루면 방문자 화면에 위젯이 한 번 붙었다 떨어진다)
  const [host] = useState(() => (typeof location !== "undefined" ? location.hostname : ""));
  const [framed] = useState(() => typeof window !== "undefined" && window.top !== window.self);
  // 레일 없는 화면은 주소만으로 알 수 없어 화면의 표시를 읽는다: 오류 화면(ErrorScreen, 클래스 er)과
  // 삭제 예약, 잠긴 워크스페이스의 안내 카드(console/[ws]/layout.tsx 의 qc-solo). 둘 다 마운트, 언마운트 때 이벤트를 보낸다.
  // 판정은 표시를 읽은 effect 에서만 바꾼다. 새 주소를 옛 표시로 판정하면 붙였다가 바로 다시 붙이게 되고,
  // 떼어 낸 첫 script 가 뒤늦게 실행되어 첫 설정(런처 숨김)이 남는다. 처음 확인하기 전(undefined)에는 붙이지 않는다
  const [mode, setMode] = useState<WidgetMode>();
  useEffect(() => {
    const check = () => setMode(widgetMode(host, path, !!document.querySelector(".er, .qc-solo"), framed));
    check();
    window.addEventListener("quiry:screen", check);
    return () => window.removeEventListener("quiry:screen", check);
  }, [host, path, framed]);
  const skip = mode === undefined || mode === "none", hideLauncher = mode === "hidden";
  useEffect(() => {
    if (skip) return;
    const off = mountQuiry(hideLauncher ? { "data-workspace": "proofer", "data-widget": "quiry", "data-launcher": "false" } : { "data-workspace": "proofer", "data-widget": "quiry" });
    // destroy 하면 콜백이 사라지므로 붙일 때마다 다시 건다. 레일 버튼이 이 이벤트를 듣는다.
    quiry()?.onUnread?.((count: number) => window.dispatchEvent(new CustomEvent("quiry:unread", { detail: count })));
    return off;
  }, [skip, hideLauncher]);
  return null;
}
