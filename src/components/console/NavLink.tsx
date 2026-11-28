"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./Icon";

// 아이콘 레일 항목. 안 읽은 문의는 숫자 대신 파랑 점(경보 빨강을 쓰지 않는다), 개수는 접근성 이름에 넣는다.
export default function NavLink({ href, label, icon, unread }: { href: string; label: string; icon: string; unread?: number }) {
  const path = usePathname();
  const on = path === href || path.startsWith(href + "/");
  const name = unread ? `${label}, 안 읽음 ${unread}` : label;
  return (
    <Link href={href} className="q-rail-item" title={name} aria-label={name} aria-current={on ? "page" : undefined}>
      <Icon name={icon} />
      {unread ? <span className="q-rail-dot" aria-hidden="true" /> : null}
    </Link>
  );
}
