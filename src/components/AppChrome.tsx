"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import "./app-chrome.css";

// 위젯과 quiry 앱이 같이 쓰는 아래 탭 바와 새 문의 버튼. 보드 CmpTabBar, CmpNewFab 하나에 대응한다
const svg = (d: ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const TAB_ICON = {
  home: svg(<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />),
  chat: svg(<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />),
  inbox: svg(<><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z" /></>),
  grid: svg(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>),
  user: svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>),
};

export type Tab = { icon: keyof typeof TAB_ICON; label: string; current?: boolean; dot?: boolean; sr?: string; href?: string; onClick?: () => void };

export function TabBar({ kind, label, tabs }: { kind: "widget" | "app"; label: string; tabs: Tab[] }) {
  return (
    <nav className={`ctb ${kind}`} aria-label={label}>
      {tabs.map((x) => {
        const body = <><span className="ic">{TAB_ICON[x.icon]}{x.dot && <span className="ctb-dot" />}</span>{x.label}{x.dot && x.sr && <span className="ctb-sr">{x.sr}</span>}</>;
        const cur = x.current ? ({ "aria-current": "page" } as const) : {};
        return x.href ? <Link key={x.icon} href={x.href} {...cur}>{body}</Link> : <button key={x.icon} type="button" onClick={x.onClick} {...cur}>{body}</button>;
      })}
    </nav>
  );
}

export const NewFabLabel = ({ text }: { text: string }) => <>{svg(<path d="M12 5v14M5 12h14" />)}{text}</>;
