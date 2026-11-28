import { requireAccount } from "@/lib/console-auth";
import SettingsNav from "./SettingsNav";

export const dynamic = "force-dynamic";

// 설정 틀: 흰 카드 안 왼쪽 설정 메뉴 216 + 본문. 테마 변수와 컨트롤은 콘솔 공통(console.css)을 그대로 쓴다.
export default async function SettingsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings`);
  const groups = [
    { label: null, items: [
      { href: "", label: "일반", perm: "workspace.settings" },
      { href: "/widgets", label: "위젯과 설치", perm: "widget.read" },
      { href: "/theme", label: "테마", perm: "theme.manage" },
      { href: "/notifications", label: "알림", perm: null },
    ] },
    { label: "사람", items: [
      { href: "/members", label: "멤버", perm: "member.read" },
      { href: "/groups", label: "권한 그룹", perm: "permission_group.manage" },
      { href: "/tokens", label: "API 토큰", perm: "api_token.manage" },
    ] },
    { label: "내 계정", items: [
      { href: "/profile", label: "내 정보", perm: null },
    ] },
  ].map((g) => ({ label: g.label, items: g.items.filter((i) => !i.perm || ctx.can(i.perm)).map(({ href, label }) => ({ href, label })) }))
    .filter((g) => g.items.length);
  return (
    <div className="q-card q-shell">
      <SettingsNav base={`/console/${ws}/settings`} groups={groups} />
      <main className="q-settings"><div className="wrap">{children}</div></main>
    </div>
  );
}
