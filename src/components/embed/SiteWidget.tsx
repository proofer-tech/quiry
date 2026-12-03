"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { mountQuiry, quiry } from "./quiry";

// quiry 자체 사이트와 콘솔의 문의 위젯(프루퍼 워크스페이스의 quiry 위젯).
// 위젯 화면과 테마 편집기(편집 중인 위젯을 직접 띄움)에서는 붙이지 않는다.
export default function SiteWidget() {
  const path = usePathname() ?? "/";
  const skip = path.startsWith("/w/") || path === "/c" || path.startsWith("/c/") || path.endsWith("/settings/theme") || path.endsWith("/settings/design");
  // 콘솔(/console...)은 떠 있는 버튼을 숨기고 레일의 문의 버튼이 위젯을 연다. 설정(보이기)은 건드리지 않는다.
  // form.quiry.me 도 콘솔 화면(랜딩 /, 방문자 설문 /f/ 를 뺀 나머지)은 같다.
  const [formHost, setFormHost] = useState(false);
  useEffect(() => setFormHost(/^form\./.test(location.hostname)), []);
  const inConsole = path === "/console" || path.startsWith("/console/") || (formHost && path !== "/" && !path.startsWith("/f/"));
  useEffect(() => {
    if (skip) return;
    const off = mountQuiry(inConsole ? { "data-workspace": "proofer", "data-widget": "quiry", "data-launcher": "false" } : { "data-workspace": "proofer", "data-widget": "quiry" });
    // destroy 하면 콜백이 사라지므로 붙일 때마다 다시 건다. 레일 버튼이 이 이벤트를 듣는다.
    quiry()?.onUnread?.((count: number) => window.dispatchEvent(new CustomEvent("quiry:unread", { detail: count })));
    return off;
  }, [skip, inConsole]);
  return null;
}
