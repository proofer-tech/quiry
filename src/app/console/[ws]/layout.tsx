import { requireAccount } from "@/lib/console-auth";
import { unreadTotal } from "@/lib/console-data";
import { mergeTheme, themeCss } from "@/lib/theme";
import RealtimeBridge from "@/components/console/RealtimeBridge";
import NavLink from "@/components/console/NavLink";
import "@/components/console/console.css";

export const dynamic = "force-dynamic";

// 콘솔 공통 틀: 좌측 내비, 상단 계정, 실시간 갱신. 색과 서체는 워크스페이스 테마 토큰(--q-*)에서 온다.
export default async function ConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/inbox`);
  const unread = await unreadTotal(ctx);
  const theme = mergeTheme(ctx.workspace.theme);
  const base = `/console/${ctx.workspace.slug}`;
  const initial = (ctx.account.name ?? ctx.account.email).slice(0, 1).toUpperCase();
  return (
    <div className="qc">
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ".qc, .qc-login") }} />
      <RealtimeBridge url={process.env.SUPABASE_URL!} pk={process.env.SUPABASE_PUBLISHABLE_KEY!} workspaceId={ctx.workspace.id} unread={unread} />
      <nav className="qc-rail" aria-label="콘솔 메뉴">
        <div className="qc-rail-logo" title={ctx.workspace.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt={ctx.workspace.name} /> : <span>{(theme.name ?? "Q").slice(0, 1)}</span>}
        </div>
        <NavLink href={`${base}/inbox`} label="수신함" icon="inbox" badge={unread} />
        <NavLink href={`${base}/contacts`} label="고객" icon="contacts" />
        <div className="qc-rail-spacer" />
        <NavLink href={`${base}/settings`} label="설정" icon="settings" />
        <details className="qc-me">
          <summary aria-label="내 계정">{ctx.account.avatar_url ? <img src={ctx.account.avatar_url} alt="" /> : <span>{initial}</span>}</summary>
          <div className="qc-me-pop">
            <strong>{ctx.account.name ?? ctx.account.email}</strong>
            <small>{ctx.account.email}</small>
            <small>{ctx.workspace.name}{ctx.isOwner ? " (소유자)" : ""}</small>
            <form action="/auth/logout" method="post"><button className="qc-btn ghost sm">로그아웃</button></form>
          </div>
        </details>
      </nav>
      <div className="qc-main">{children}</div>
    </div>
  );
}
