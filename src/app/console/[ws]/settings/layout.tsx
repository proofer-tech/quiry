import { requireAccount } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { privacyOn } from "@/lib/legal";
import SettingsNav from "./SettingsNav";

export const dynamic = "force-dynamic";

// 설정 틀: 흰 카드 안 왼쪽 설정 메뉴 216 + 본문. 테마 변수와 컨트롤은 콘솔 공통(console.css)을 그대로 쓴다.
export default async function SettingsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings`);
  const groups = [
    { label: null, items: [
      { href: "", label: t(ctx.locale, "settings.nav.general"), perm: "workspace.settings" },
      { href: "/widgets", label: t(ctx.locale, "settings.nav.widgets"), perm: "widget.read" },
      { href: "/theme", label: t(ctx.locale, "settings.nav.theme"), perm: "theme.manage" },
      { href: "/notifications", label: t(ctx.locale, "settings.nav.notifications"), perm: null },
      // 처리방침 시행일이 정해지기 전(초안)에는 숨긴다
      ...(privacyOn() ? [{ href: "/legal", label: t(ctx.locale, "settings.nav.legal"), perm: null }] : []),
    ] },
    { label: t(ctx.locale, "settings.nav.groupPeople"), items: [
      { href: "/members", label: t(ctx.locale, "settings.nav.members"), perm: "member.read" },
      { href: "/groups", label: t(ctx.locale, "settings.nav.groups"), perm: "permission_group.manage" },
      { href: "/tokens", label: t(ctx.locale, "settings.nav.tokens"), perm: "api_token.manage" },
    ] },
    { label: t(ctx.locale, "settings.nav.groupAccount"), items: [
      { href: "/profile", label: t(ctx.locale, "settings.nav.profile"), perm: null },
    ] },
  ].map((g) => ({ label: g.label, items: g.items.filter((i) => !i.perm || ctx.can(i.perm)).map(({ href, label }) => ({ href, label })) }))
    .filter((g) => g.items.length);
  return (
    <div className="q-card q-shell">
      <SettingsNav base={`/console/${ws}/settings`} groups={groups} title={t(ctx.locale, "settings.nav.title")} ariaLabel={t(ctx.locale, "settings.nav.ariaLabel")} />
      <main className="q-settings"><div className="wrap">{children}</div></main>
    </div>
  );
}
