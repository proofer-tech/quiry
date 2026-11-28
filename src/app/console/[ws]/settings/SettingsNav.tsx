"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string };

export default function SettingsNav({ base, groups, title, ariaLabel }: { base: string; groups: { label: string | null; items: Item[] }[]; title: string; ariaLabel: string }) {
  const path = usePathname();
  return (
    <nav className="q-side" aria-label={ariaLabel}>
      <h2>{title}</h2>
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
