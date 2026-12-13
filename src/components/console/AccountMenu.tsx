import Link from "next/link";
import { t, type Locale } from "@/lib/i18n";
import { profileUrl } from "@/lib/base-url";
import type { AvatarFields } from "@/lib/avatar";
import Avatar from "./Avatar";
import Icon from "./Icon";
import NavLink from "./NavLink";
import { Popover } from "./Popover";

// 모든 앱 레일(문의, 폼, 고객, 링크, 센드, 패밀리)의 아바타 메뉴. 시안 AccountMenu: 머리(이름, 이메일, 워크스페이스), 내 정보, 로그아웃.
// 내 정보는 어느 앱에서든 quiry.me 의 ?app=family 로 간다(profileUrl). 767 이하는 메뉴 대신 내 정보로 바로 가는 탭이다.
export default function AccountMenu({ account, workspace, isOwner, L }: {
  account: AvatarFields & { email: string; name: string | null };
  workspace: { name: string; slug: string };
  isOwner: boolean;
  L: Locale;
}) {
  const me = account.name ?? account.email;
  const profile = profileUrl(workspace.slug);
  return (
    <>
      <NavLink href={profile} match={`/console/${workspace.slug}/settings`} label={t(L, "console.shell.profile")} locale={L} mobile><Avatar who={account} label={me} /></NavLink>
      <Popover className="q-me" summary={<summary aria-label={t(L, "console.shell.accountButton", { name: me })} aria-haspopup="menu">
          <Avatar who={account} label={me} />
        </summary>}>
        <div className="q-pop" role="menu" aria-label={t(L, "console.shell.accountMenu")}>
          <div className="q-me-head">
            <Avatar who={account} label={me} size="" />
            <span className="q-me-who"><b>{me}</b><span>{account.email}</span><span>{isOwner ? t(L, "console.shell.workspaceOwner", { workspace: workspace.name }) : workspace.name}</span></span>
          </div>
          <div className="q-me-sep" role="separator" />
          <Link className="q-me-item" role="menuitem" href={profile}><Icon name="user" />{t(L, "console.shell.profile")}<span className="ch"><Icon name="link" /></span></Link>
          <form action="/auth/logout" method="post"><button className="q-me-item" role="menuitem"><Icon name="logout" />{t(L, "console.shell.logout")}</button></form>
        </div>
      </Popover>
    </>
  );
}
