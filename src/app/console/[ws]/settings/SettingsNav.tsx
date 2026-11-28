"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function SettingsNav({ base, items }: { base: string; items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="qs-nav" aria-label="설정 메뉴">
      <h2>설정</h2>
      {items.map((i) => {
        const href = base + i.href;
        const on = i.href === "" ? path === base : path.startsWith(href);
        return <Link key={href} href={href} className={on ? "on" : ""}>{i.label}</Link>;
      })}
    </nav>
  );
}
