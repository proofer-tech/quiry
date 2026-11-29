"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// 사이트 화면 탭. 기본 탭은 정확히 같은 주소일 때만, 나머지는 그 아래 주소까지 켠다
export default function SiteTabs({ base, tabs, ariaLabel }: { base: string; tabs: { href: string; label: string }[]; ariaLabel: string }) {
  const path = usePathname();
  return (
    <nav className="q-tabs" aria-label={ariaLabel} style={{ marginBottom: 28 }}>
      {tabs.map((tb) => {
        const href = base + tb.href;
        const on = tb.href === "" ? path === base : path === href || path.startsWith(href + "/");
        return <Link key={href} href={href} className="q-tab" aria-current={on ? "page" : undefined}>{tb.label}</Link>;
      })}
    </nav>
  );
}
