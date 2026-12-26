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
  const [framed] = useState(() => typeof window !== "undefined" && window.top !== window.self);
  // 오류 화면(ErrorScreen, 클래스 er)을 본 경로. 클라이언트에서 오류 경계가 나중에 뜨거나 걷혀도 알 수 있게
  // ErrorScreen 이 마운트, 언마운트 때 이벤트를 보내고, 경로가 바뀌면 다시 확인한다.
  // 처음 확인하기 전(undefined)에는 붙이지 않는다. 붙였다가 바로 다시 붙이면 떼어 낸 첫 script 가 뒤늦게 실행되어 첫 설정(런처 숨김)이 남는다
  const [errAt, setErrAt] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const check = () => setErrAt(document.querySelector(".er") ? path : null);
    check();
    window.addEventListener("quiry:errorpage", check);
    return () => window.removeEventListener("quiry:errorpage", check);
  }, [path]);
  const mode = widgetMode(host, path, errAt === path, framed);
  const skip = errAt === undefined || mode === "none", hideLauncher = mode === "hidden";
  useEffect(() => {
    if (skip) return;
    const off = mountQuiry(hideLauncher ? { "data-workspace": "proofer", "data-widget": "quiry", "data-launcher": "false" } : { "data-workspace": "proofer", "data-widget": "quiry" });
    // destroy 하면 콜백이 사라지므로 붙일 때마다 다시 건다. 레일 버튼이 이 이벤트를 듣는다.
    quiry()?.onUnread?.((count: number) => window.dispatchEvent(new CustomEvent("quiry:unread", { detail: count })));
    return off;
  }, [skip, hideLauncher]);
  return null;
}
