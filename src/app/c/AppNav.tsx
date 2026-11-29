import Link from "next/link";
import { t, type Locale } from "@/lib/i18n";

const I = { fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, viewBox: "0 0 24 24" } as const;

// 하단 탭(문의함, 서비스, 내 정보). 새 답변이 있으면 문의함에 점
export default function AppNav({ L, cur, unread }: { L: Locale; cur: "inbox" | "services" | "me"; unread: boolean }) {
  const a = (k: typeof cur) => (cur === k ? ({ "aria-current": "page" } as const) : {});
  return (
    <nav className="qw-nav" aria-label={t(L, "app.nav.label")}>
      <Link href="/c" {...a("inbox")}><span className="ic"><svg {...I}><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z" /></svg>{unread && <span className="dot" />}</span>{t(L, "app.nav.inbox")}{unread && <span className="sr">{t(L, "app.nav.unreadSr")}</span>}</Link>
      <Link href="/c/services" {...a("services")}><span className="ic"><svg {...I}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg></span>{t(L, "app.nav.services")}</Link>
      <Link href="/c/me" {...a("me")}><span className="ic"><svg {...I}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg></span>{t(L, "app.nav.me")}</Link>
    </nav>
  );
}
