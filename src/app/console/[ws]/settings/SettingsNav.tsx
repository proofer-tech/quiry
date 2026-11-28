"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string };

export default function SettingsNav({ base, groups }: { base: string; groups: { label: string | null; items: Item[] }[] }) {
  const path = usePathname();
  return (
    <nav className="q-side" aria-label="설정 메뉴">
      <h2>설정</h2>
      {groups.map((g, n) => (
        <div key={n}>
          {g.label && <div className="q-side-label">{g.label}</div>}
          <div className="q-side-group">
            {g.items.map((i) => {
              const href = base + i.href;
              const on = i.href === "" ? path === base : path.startsWith(href);
              return <Link key={href} href={href} className="q-nav-item" aria-current={on ? "page" : undefined}><span>{i.label}</span></Link>;
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
