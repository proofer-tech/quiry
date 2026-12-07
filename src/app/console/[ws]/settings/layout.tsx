import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { t } from "@/lib/i18n";
import { privacyOn } from "@/lib/legal";
import { visibleSites } from "@/lib/settings/sites";
import SiteIcon from "@/components/console/SiteIcon";
import ConsoleHelpButton from "@/components/console/ConsoleHelpButton";
import SettingsNav from "./SettingsNav";

export const dynamic = "force-dynamic";

const PLUS = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ margin: "0 2px", flex: "none" }}><path d="M12 5v14M5 12h14" /></svg>;

// 설정 틀: 흰 카드 안 왼쪽 설정 메뉴 216 + 본문. 사이트가 많아도 전부 보이고 스크롤은 메뉴 안에서 한다
export default async function SettingsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings`);
  const sites = await visibleSites(ctx);
  const canAddSite = await canSite(ctx, "site.manage", null);
  const T = (k: string) => t(ctx.locale, k);
  const groups = [
    { label: T("settings.nav.groupWorkspace"), items: [
      { href: "", label: T("settings.nav.general"), perm: "workspace.settings" },
      { href: "/design", label: T("settings.nav.design"), perm: "workspace.settings" },
      { href: "/conversation", label: T("settings.nav.conversation"), perm: "workspace.settings" },
      { href: "/notifications", label: T("settings.nav.notifications"), perm: "workspace.settings" },
      { href: "/integrations", label: T("settings.nav.integrations"), perm: null },
      { href: "/contact-fields", label: T("settings.nav.contactFields"), perm: null },
      // 처리방침 시행일이 정해지기 전(초안)에는 숨긴다
      ...(privacyOn() ? [{ href: "/legal", label: T("settings.nav.legal"), perm: null }] : []),
    ] },
    { label: T("settings.nav.groupSites"), items: [
      ...sites.map((s) => ({ href: `/sites/${s.key}`, label: s.name, perm: null, icon: <SiteIcon src={s.icon} name={s.name} /> })),
      ...(canAddSite ? [{ href: "/sites/new", label: T("settings.nav.addSite"), perm: null, icon: PLUS }] : []),
    ] },
    { label: T("settings.nav.groupPeople"), items: [
      { href: "/members", label: T("settings.nav.members"), perm: "member.read" },
      { href: "/groups", label: T("settings.nav.groups"), perm: "permission_group.manage" },
      { href: "/tokens", label: T("settings.nav.tokens"), perm: "api_token.manage" },
    ] },
    { label: T("settings.nav.groupAccount"), items: [
      { href: "/profile", label: T("settings.nav.profile"), perm: null },
      { href: "/me/notifications", label: T("settings.nav.myNotifications"), perm: null },
    ] },
  ].map((g, n, all) => ({ acct: n === all.length - 1, label: g.label, items: g.items.filter((i) => !i.perm || ctx.can(i.perm)).map(({ href, label, ...r }) => ({ href, label, icon: (r as { icon?: React.ReactNode }).icon })) }))
    .filter((g) => g.items.length);
  return (
    <div className="q-card q-shell">
      <SettingsNav base={`/console/${ws}/settings`} groups={groups} title={T("settings.nav.title")} ariaLabel={T("settings.nav.ariaLabel")} />
      <main className="q-settings"><div className="wrap">{children}
        <div className="q-help-m"><ConsoleHelpButton label={T("console.shell.contactProofer")} unreadLabel={T("console.shell.contactProoferUnread")} spot="console-settings-mobile" className="q-btn ghost" text /></div>
        {/* 767 이하에서만 보이는 로그아웃(계정 메뉴의 로그아웃과 같은 동작) */}
        <form action="/auth/logout" method="post" className="q-logout-m"><button className="q-btn ghost" style={{ color: "var(--q-ink-sub)" }}>{T("console.shell.logout")}</button></form>
      </div></main>
    </div>
  );
}
