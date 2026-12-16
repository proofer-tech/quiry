"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { mountQuiry, quiry } from "./quiry";

// quiry 자체 사이트와 콘솔의 문의 위젯(프루퍼 워크스페이스의 quiry 위젯).
// 위젯 화면과 테마 편집기(편집 중인 위젯을 직접 띄움)에서는 붙이지 않는다.
export default function SiteWidget() {
  const path = usePathname() ?? "/";
  // form.quiry.me 도 콘솔 화면(랜딩 /, 방문자 설문 /f/ 를 뺀 나머지)은 같다.
  // 아무것도 그리지 않으니 첫 렌더부터 호스트를 읽는다(effect 로 미루면 방문자 설문에 위젯이 한 번 붙었다 떨어진다)
  const [formHost] = useState(() => typeof location !== "undefined" && /^form\./.test(location.hostname));
  // link.quiry.me: 짧은 주소 이동 화면(/<hash>)과 멈춘 링크 화면은 방문자 화면이라 붙이지 않고, 콘솔(/<ws>/links...)은 레일 버튼으로 연다
  const [linkHost] = useState(() => typeof location !== "undefined" && /^link\./.test(location.hostname));
  // lead.quiry.me 는 모든 화면이 콘솔이다(레일의 프루퍼에 문의하기 버튼이 위젯을 연다)
  const [leadHost] = useState(() => typeof location !== "undefined" && /^lead\./.test(location.hostname));
  const linkVisit = path.startsWith("/link/go/") || path.startsWith("/link/gone") || (linkHost && /^\/[A-Za-z0-9]{6,12}$/.test(path));
  // 방문자 설문(form 호스트 /f/, 본 호스트 /form/f/)은 고객 워크스페이스의 화면이고 고객 사이트 팝업 iframe 으로도 뜨므로 붙이지 않는다
  const visitorForm = path.startsWith("/form/f/") || (formHost && path.startsWith("/f/"));
  const skip = visitorForm || linkVisit || path.startsWith("/w/") || path === "/c" || path.startsWith("/c/") || path.endsWith("/settings/theme") || path.endsWith("/settings/design");
  // 콘솔(/console...)은 떠 있는 버튼을 숨기고 레일의 문의 버튼이 위젯을 연다. 설정(보이기)은 건드리지 않는다.
  const inConsole = leadHost || path === "/console" || path.startsWith("/console/") || path.startsWith("/lead/") || (formHost && path !== "/" && !path.startsWith("/f/")) || (linkHost && /^\/[^/]+\/links(\/|$)/.test(path));
  // 오류 화면(ErrorScreen, 클래스 er)에는 콘솔 레일이 없어 레일 버튼으로 열 수 없으므로 콘솔 경로여도 런처를 보인다.
  // 클라이언트에서 오류 경계가 나중에 떠도 알 수 있게 ErrorScreen 이 마운트되면 이벤트를 보낸다
  const [errPage, setErrPage] = useState(false);
  useEffect(() => {
    const on = () => setErrPage(true);
    if (document.querySelector(".er")) on();
    window.addEventListener("quiry:errorpage", on);
    return () => window.removeEventListener("quiry:errorpage", on);
  }, []);
  const hideLauncher = inConsole && !errPage;
  useEffect(() => {
    if (skip) return;
    const off = mountQuiry(hideLauncher ? { "data-workspace": "proofer", "data-widget": "quiry", "data-launcher": "false" } : { "data-workspace": "proofer", "data-widget": "quiry" });
    // destroy 하면 콜백이 사라지므로 붙일 때마다 다시 건다. 레일 버튼이 이 이벤트를 듣는다.
    quiry()?.onUnread?.((count: number) => window.dispatchEvent(new CustomEvent("quiry:unread", { detail: count })));
    return off;
  }, [skip, hideLauncher]);
  return null;
}
