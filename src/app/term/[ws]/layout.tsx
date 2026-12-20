import Link from "next/link";
import { currentUser } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { mergeTheme, themeCss } from "@/lib/theme";
import { baseUrl } from "@/lib/base-url";
import AccountMenu from "@/components/console/AccountMenu";
import Icon from "@/components/console/Icon";
import { settingsHome } from "@/lib/settings-apps";
import AppRail from "@/components/console/AppRail";
import ConsoleHelpButton from "@/components/console/ConsoleHelpButton";
import type { Metadata } from "next";
import { termCtx, termTemplate } from "../title";
import "@/styles/q-base.css";
import "@/components/console/console.css";
import "../../send/send.css";
import "../term.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return { title: termTemplate("ko") };
  return { title: termTemplate((await termCtx((await params).ws)).locale) };
}

// quiry 약관과 동의 콘솔 틀(시안 TermItems 의 레일): 워크스페이스 로고, 약관과 동의(연두), 아래쪽에 다른 앱 즐겨찾기, 앱 바꾸기, 매뉴얼, 설정, 내 계정.
export default async function TermConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  if (!(await currentUser())) return children;
  const ctx = await termCtx(ws);
  const L = ctx.locale;
  const theme = mergeTheme(ctx.workspace.theme);
  const slug = ctx.workspace.slug;
  const quiry = baseUrl();
  return (
    <div className="qc sd-console td-console q-app-term">
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ":root") }} />
      <nav className="q-rail" aria-label={t(L, "term.rail.label")}>
        <Link href={`${quiry}/family`} className="q-rail-logo" aria-label={t(L, "term.rail.logo", { workspace: ctx.workspace.name })} title={ctx.workspace.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt="" /> : <span aria-hidden="true">{(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)}</span>}
        </Link>
        <Link href={`/console/${slug}`} className="q-rail-item" aria-current="page" aria-label={t(L, "term.rail.go")} title={t(L, "term.rail.tip")}><Icon name="file-check" /></Link>
        <div className="q-rail-spacer" />
        <AppRail current="term" L={L} ws={ctx.workspace} account={ctx.account.id} settings={ctx.workspace.settings} can={ctx.can} />
        <ConsoleHelpButton label={t(L, "console.shell.contactProofer")} unreadLabel={t(L, "console.shell.contactProoferUnread")} spot="console-rail" className="q-rail-item q-rail-doc" />
        <a className="q-rail-item q-rail-doc" href={`${quiry}${L === "en" ? "/en/docs" : "/docs"}`} target="_blank" rel="noopener" title={t(L, "console.shell.manual")} aria-label={t(L, "console.shell.manual")}><Icon name="book" /></a>
        <a className="q-rail-item q-rail-set" href={settingsHome("term", `${quiry}/console/${slug}`)} title={t(L, "console.shell.settings")} aria-label={t(L, "console.shell.settings")}><Icon name="settings" /></a>
        <AccountMenu account={ctx.account} workspace={ctx.workspace} isOwner={ctx.isOwner} L={L} />
      </nav>
      <div className="qc-main">{children}</div>
    </div>
  );
}
