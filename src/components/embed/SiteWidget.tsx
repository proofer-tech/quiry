"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { mountQuiry, quiry } from "./quiry";
import { widgetMode } from "./widget-mode";

// quiry 자체 사이트와 콘솔의 문의 위젯(프루퍼 워크스페이스의 quiry 위젯).
// 화면별 판정(붙이지 않음 / 런처 숨김 / 보임)은 widget-mode.ts 에 있다.
export default function SiteWidget() {
  const path = usePathname() ?? "/";
  // 아무것도 그리지 않으니 첫 렌더부터 호스트를 읽는다(effect 로 미루면 방문자 화면에 위젯이 한 번 붙었다 떨어진다)
  const [host] = useState(() => (typeof location !== "undefined" ? location.hostname : ""));
  const mode = widgetMode(host, path);
  const skip = mode === "none";
  // 오류 화면(ErrorScreen, 클래스 er)에는 콘솔 레일이 없어 레일 버튼으로 열 수 없으므로 콘솔 경로여도 런처를 보인다.
  // 클라이언트에서 오류 경계가 나중에 떠도 알 수 있게 ErrorScreen 이 마운트되면 이벤트를 보낸다
  const [errPage, setErrPage] = useState(false);
  useEffect(() => {
    const on = () => setErrPage(true);
    if (document.querySelector(".er")) on();
    window.addEventListener("quiry:errorpage", on);
    return () => window.removeEventListener("quiry:errorpage", on);
  }, []);
  const hideLauncher = mode === "hidden" && !errPage;
  useEffect(() => {
    if (skip) return;
    const off = mountQuiry(hideLauncher ? { "data-workspace": "proofer", "data-widget": "quiry", "data-launcher": "false" } : { "data-workspace": "proofer", "data-widget": "quiry" });
    // destroy 하면 콜백이 사라지므로 붙일 때마다 다시 건다. 레일 버튼이 이 이벤트를 듣는다.
    quiry()?.onUnread?.((count: number) => window.dispatchEvent(new CustomEvent("quiry:unread", { detail: count })));
    return off;
  }, [skip, hideLauncher]);
  return null;
}
