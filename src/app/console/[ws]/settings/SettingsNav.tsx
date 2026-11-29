"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import type { ReactNode } from "react";

type Item = { href: string; label: string; icon?: ReactNode };

export default function SettingsNav({ base, groups, title, ariaLabel }: { base: string; groups: { label: string | null; items: Item[]; acct?: boolean }[]; title: string; ariaLabel: string }) {
  const path = usePathname();
  const router = useRouter();
  // 767 이하에서는 설정 화면을 쓰지 않는다: 내 정보와 내 알림 밖의 설정 주소는 내 정보로 보낸다
  useEffect(() => {
    if (matchMedia("(max-width: 767px)").matches && !/\/settings\/(profile|me\/notifications)(\/|$)/.test(path)) router.replace(`${base}/profile`);
  }, [path, base, router]);
  return (
    <nav className="q-side" aria-label={ariaLabel}>
      <h2>{title}</h2>
      {groups.map((g, n) => (
        <div key={n} className={g.acct ? "q-nav-acct" : undefined}>
          {g.label && <div className="q-side-label" style={n === 0 ? { paddingTop: 4 } : undefined}>{g.label}</div>}
          <div className="q-side-group">
            {g.items.map((i) => {
              const href = base + i.href;
              const on = i.href === "" ? path === base : path === href || path.startsWith(href + "/");
              return <Link key={href} href={href} className="q-nav-item" aria-current={on ? "page" : undefined}>{i.icon}<span>{i.label}</span></Link>;
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
