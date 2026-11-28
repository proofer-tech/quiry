import { requireAccount } from "@/lib/console-auth";
import { mergeTheme, themeCss } from "@/lib/theme";
import SettingsNav from "./SettingsNav";
import "./settings.css";

export const dynamic = "force-dynamic";

// 설정 전용 레이아웃. 콘솔 공통 레이아웃 안에서도, 단독으로도 렌더된다.
export default async function SettingsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings`);
  const items = [
    { href: "", label: "일반", perm: "workspace.settings" },
    { href: "/widgets", label: "위젯", perm: "widget.read" },
    { href: "/theme", label: "테마", perm: "theme.manage" },
    { href: "/members", label: "구성원", perm: "member.read" },
    { href: "/groups", label: "권한 그룹", perm: "permission_group.manage" },
    { href: "/tokens", label: "API 토큰", perm: "api_token.manage" },
    { href: "/notifications", label: "알림", perm: null },
  ].filter((i) => !i.perm || ctx.can(i.perm));
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: themeCss(mergeTheme(ctx.workspace.theme), ".qs") }} />
      <div className="qs">
        <SettingsNav base={`/console/${ws}/settings`} items={items.map(({ href, label }) => ({ href, label }))} />
        <main className="qs-main">{children}</main>
      </div>
    </>
  );
}
