import type { Metadata } from "next";
import Link from "next/link";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { mergeTheme, themeCss } from "@/lib/theme";
import NavLink from "@/components/console/NavLink";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import { linkBaseUrl } from "@/lib/base-url";
import RailIntro from "@/components/console/RailIntro";
import ConsoleHelpButton from "@/components/console/ConsoleHelpButton";
import "@/styles/q-base.css";
import "@/components/console/console.css";
import "../form.css";

export const dynamic = "force-dynamic";

// 탭 제목 틀: '{화면} - quiry 폼'. 계정 언어를 따르고 로그인 전이면 한국어
export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  const ctx = (await currentUser()) ? await requireAccount((await params).ws, undefined, { allowLocked: true }).catch(() => null) : null;
  const brand = t(ctx?.locale ?? "ko", "form.title.brand");
  return { title: { default: brand, template: `%s - ${brand}` } };
}

const QUIRY = "https://quiry.me";

// quiry 폼 콘솔 틀(시안 FormList 레일): 워크스페이스 로고, 설문, 아래쪽에 quiry 받은 문의(파랑), 프루퍼에 문의하기, 매뉴얼, 내 계정.
// 로그인 확인과 로그인 이동은 각 화면(ConsolePlace)이 next 를 알고 있으므로 여기서는 로그인한 경우에만 멤버 검사를 한다.
export default async function FormConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  if (!(await currentUser())) return children;
  const ctx = await requireAccount(ws, undefined, { allowLocked: true }); // 멤버가 아니면 quiry.me 콘솔과 같은 금지 화면(/console/forbidden)
  const L = ctx.locale;
  const theme = mergeTheme(ctx.workspace.theme);
  const me = ctx.account.name ?? ctx.account.email;
  const base = `/${ctx.workspace.slug}`;
  return (
    <div className="qc qf-console">
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ":root") }} />
      <nav className="q-rail" aria-label={t(L, "form.rail.label")}>
        <Link href={base} className="q-rail-logo" aria-label={t(L, "form.rail.logo", { workspace: ctx.workspace.name })} title={ctx.workspace.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt="" /> : <span aria-hidden="true">{(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)}</span>}
        </Link>
        <NavLink href={base} label={t(L, "form.rail.surveys")} icon="form" locale={L} />
        <div className="q-rail-spacer" />
        <RailIntro kind="form_inbox" icon="inbox" accent="var(--q-primary)" title={t(L, "intro.inbox.title")} body={t(L, "intro.inbox.body")} ok={t(L, "intro.ok")} go={t(L, "intro.inbox.go")} href={`${QUIRY}/console/${ctx.workspace.slug}/inbox`}>
          <a className="q-rail-item qf-to-quiry" href={`${QUIRY}/console/${ctx.workspace.slug}/inbox`} title={t(L, "console.inbox.title")} aria-label={t(L, "form.rail.toInbox")}><Icon name="inbox" /></a>
        </RailIntro>
        {/* quiry 링크 바로가기(시안 FormList). 767 이하 아래 탭에는 넣지 않는다(.q-rail-doc) */}
        <RailIntro kind="link_shortcut" icon="chain" accent="var(--q-link)" title={t(L, "intro.link.form.title")} body={t(L, "intro.link.form.body")} ok={t(L, "intro.ok")} go={t(L, "intro.link.go")} href={`${linkBaseUrl()}/${ctx.workspace.slug}/links`}>
          <a className="q-rail-item q-rail-doc q-rail-link" href={`${linkBaseUrl()}/${ctx.workspace.slug}/links`} title={t(L, "link.rail.tip")} aria-label={t(L, "link.rail.go")}><Icon name="chain" /></a>
        </RailIntro>
        <ConsoleHelpButton label={t(L, "console.shell.contactProofer")} unreadLabel={t(L, "console.shell.contactProoferUnread")} spot="console-rail" className="q-rail-item q-rail-doc" />
        <a className="q-rail-item q-rail-doc" href={`${QUIRY}${L === "en" ? "/en/docs" : "/docs"}`} target="_blank" rel="noopener" title={t(L, "console.shell.manual")} aria-label={t(L, "console.shell.manual")}><Icon name="book" /></a>
        <a className="q-rail-item qf-me" href={`${QUIRY}/console/${ctx.workspace.slug}/settings/profile`} title={t(L, "console.shell.profile")} aria-label={t(L, "console.shell.accountButton", { name: me })}><Avatar who={ctx.account} label={me} /></a>
      </nav>
      <div className="qc-main">{children}</div>
    </div>
  );
}
