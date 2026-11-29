"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { mountQuiry } from "./quiry";

// quiry 자체 사이트와 콘솔의 문의 위젯(프루퍼 워크스페이스의 quiry 위젯).
// 위젯 화면과 테마 편집기(편집 중인 위젯을 직접 띄움)에서는 붙이지 않는다.
export default function SiteWidget() {
  const path = usePathname() ?? "/";
  const skip = path.startsWith("/w/") || path === "/c" || path.startsWith("/c/") || path.endsWith("/settings/theme") || path.endsWith("/settings/design");
  useEffect(() => {
    if (skip) return;
    return mountQuiry({ "data-workspace": "proofer", "data-widget": "quiry" });
  }, [skip]);
  return null;
}
