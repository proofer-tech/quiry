import Link from "next/link";
import { requireAccount } from "@/lib/console-auth";
import { unreadTotal } from "@/lib/console-data";
import { t } from "@/lib/i18n";
import { mergeTheme, themeCss } from "@/lib/theme";
import RealtimeBridge from "@/components/console/RealtimeBridge";
import NavLink from "@/components/console/NavLink";
import { Popover } from "@/components/console/Popover";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import "@/styles/q-base.css";
import "@/components/console/console.css";

export const dynamic = "force-dynamic";

// 콘솔 공통 틀: 아이콘 레일, 계정 메뉴, 실시간 갱신. 색, 모서리, 서체는 워크스페이스 테마(--q-*) 하나에서 온다.
export default async function ConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/inbox`);
  const unread = await unreadTotal(ctx);
  const theme = mergeTheme(ctx.workspace.theme);
  const base = `/console/${ctx.workspace.slug}`;
  const me = ctx.account.name ?? ctx.account.email;
  const L = ctx.locale;
  return (
    <div className="qc">
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ":root") }} />
      {/* 마지막으로 연 워크스페이스 기록(워크스페이스 선택 화면의 "최근" 태그) */}
      <script dangerouslySetInnerHTML={{ __html: `document.cookie="q_last_ws=${ctx.workspace.slug};path=/;max-age=31536000;samesite=lax"` }} />
      <RealtimeBridge url={process.env.SUPABASE_URL!} pk={process.env.SUPABASE_PUBLISHABLE_KEY!} workspaceId={ctx.workspace.id} unread={unread} />
      <nav className="q-rail" aria-label={t(L, "console.shell.railLabel")}>
        {/* 홈 화면이 생기기 전까지 로고는 받은 문의로 */}
        <Link href={`${base}/inbox`} className="q-rail-logo" aria-label={t(L, "console.shell.logoLabel", { workspace: ctx.workspace.name })} title={ctx.workspace.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt="" /> : <span aria-hidden="true">{(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)}</span>}
        </Link>
        <NavLink href={`${base}/inbox`} label={t(L, "console.inbox.title")} icon="inbox" unread={unread} locale={L} />
        <NavLink href={`${base}/contacts`} label={t(L, "console.contacts.title")} icon="contacts" locale={L} />
        <div className="q-rail-spacer" />
        <NavLink href={`${base}/settings`} label={t(L, "console.shell.settings")} icon="settings" locale={L} />
        <Popover className="q-me" summary={<summary aria-label={t(L, "console.shell.accountButton", { name: me })} aria-haspopup="menu">
            <Avatar who={ctx.account} label={me} />
          </summary>}>
          <div className="q-pop" role="menu" aria-label={t(L, "console.shell.accountMenu")}>
            <div className="q-me-head">
              <Avatar who={ctx.account} label={me} size="" />
              <span className="q-me-who"><b>{me}</b><span>{ctx.account.email}</span><span>{ctx.isOwner ? t(L, "console.shell.workspaceOwner", { workspace: ctx.workspace.name }) : ctx.workspace.name}</span></span>
            </div>
            <div className="q-me-sep" role="separator" />
            <Link className="q-me-item" role="menuitem" href={`${base}/settings/profile`}><Icon name="user" />{t(L, "console.shell.profile")}<span className="ch"><Icon name="link" /></span></Link>
            <form action="/auth/logout" method="post"><button className="q-me-item" role="menuitem"><Icon name="logout" />{t(L, "console.shell.logout")}</button></form>
          </div>
        </Popover>
      </nav>
      <div className="qc-main">{children}</div>
    </div>
  );
}
