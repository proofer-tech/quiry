import { TabBar } from "@/components/AppChrome";
import { t, type Locale } from "@/lib/i18n";

// 하단 탭(문의함, 서비스, 앱, 내 정보). 새 답변이 있으면 문의함에 점
export default function AppNav({ L, cur, unread }: { L: Locale; cur: "inbox" | "services" | "me"; unread: boolean }) {
  return <TabBar kind="app" label={t(L, "app.nav.label")} tabs={[
    { icon: "inbox", href: "/c", label: t(L, "app.nav.inbox"), current: cur === "inbox", dot: unread, sr: t(L, "app.nav.unreadSr") },
    { icon: "grid", href: "/c/services", label: t(L, "app.nav.services"), current: cur === "services" },
    { icon: "grid", href: "https://quiry.me/family", label: t(L, "app.nav.family") },
    { icon: "user", href: "/c/me", label: t(L, "app.nav.me"), current: cur === "me" },
  ]} />;
}
