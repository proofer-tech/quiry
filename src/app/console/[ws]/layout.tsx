import Link from "next/link";
import { requireAccount } from "@/lib/console-auth";
import { unreadTotal } from "@/lib/console-data";
import { mergeTheme, themeCss } from "@/lib/theme";
import RealtimeBridge from "@/components/console/RealtimeBridge";
import NavLink from "@/components/console/NavLink";
import { Popover } from "@/components/console/Popover";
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
  return (
    <div className="qc">
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ":root") }} />
      <RealtimeBridge url={process.env.SUPABASE_URL!} pk={process.env.SUPABASE_PUBLISHABLE_KEY!} workspaceId={ctx.workspace.id} unread={unread} />
      <nav className="q-rail" aria-label="콘솔 메뉴">
        {/* 홈 화면이 생기기 전까지 로고는 받은 문의로 */}
        <Link href={`${base}/inbox`} className="q-rail-logo" aria-label={`${ctx.workspace.name}, 받은 문의`} title={ctx.workspace.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt="" /> : <span aria-hidden="true">{(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)}</span>}
        </Link>
        <NavLink href={`${base}/inbox`} label="받은 문의" icon="inbox" unread={unread} />
        <NavLink href={`${base}/contacts`} label="고객" icon="contacts" />
        <div className="q-rail-spacer" />
        <NavLink href={`${base}/settings`} label="설정" icon="settings" />
        <Popover className="q-me" summary={<summary aria-label={`내 계정, ${me}`}>
            <span className="q-av sm">{ctx.account.avatar_url ? <img src={ctx.account.avatar_url} alt="" /> : me.slice(0, 1).toUpperCase()}</span>
          </summary>}>
          <div className="q-pop">
            <strong>{me}</strong>
            <small>{ctx.account.email}</small>
            <small>{ctx.workspace.name}{ctx.isOwner ? " · 소유자" : ""}</small>
            <form action="/auth/logout" method="post" style={{ marginTop: 8 }}><button className="q-btn outline">로그아웃</button></form>
          </div>
        </Popover>
      </nav>
      <div className="qc-main">{children}</div>
    </div>
  );
}
