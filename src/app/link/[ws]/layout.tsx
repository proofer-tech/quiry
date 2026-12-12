import Link from "next/link";
import { currentUser } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { mergeTheme, themeCss } from "@/lib/theme";
import { baseUrl, formBaseUrl, sendBaseUrl } from "@/lib/base-url";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import ConsoleHelpButton from "@/components/console/ConsoleHelpButton";
import type { Metadata } from "next";
import { linkCtx, linkTemplate } from "../title";
import ToastHost from "../ToastHost";
import { servicesOn } from "@/lib/services-on";
import LkIcon from "../LkIcon";
import "@/styles/q-base.css";
import "@/components/console/console.css";
import "../link.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return { title: linkTemplate("ko") };
  return { title: linkTemplate((await linkCtx((await params).ws)).locale) };
}

// quiry link 콘솔 틀(시안 Link* 보드의 레일): 워크스페이스 로고, 링크(하늘), 아래쪽에 quiry 받은 문의(파랑), quiry 폼(청록), 프루퍼에 문의하기, 매뉴얼, 내 계정.
// 로그인 이동은 각 화면이 next 를 알고 있으므로 여기서는 로그인한 경우에만 멤버 검사를 한다.
export default async function LinkConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  if (!(await currentUser())) return children;
  const ctx = await linkCtx(ws);
  const L = ctx.locale;
  const theme = mergeTheme(ctx.workspace.theme);
  const me = ctx.account.name ?? ctx.account.email;
  const slug = ctx.workspace.slug;
  const quiry = baseUrl();
  const formOn = servicesOn(ctx.workspace.settings).form;
  return (
    <div className="qc lk-console">
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ":root") }} />
      <nav className="q-rail" aria-label={t(L, "link.console.rail.label")}>
        <Link href={`/${slug}/links`} className="q-rail-logo" aria-label={t(L, "link.console.rail.logo", { workspace: ctx.workspace.name })} title={ctx.workspace.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt="" /> : <span aria-hidden="true">{(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)}</span>}
        </Link>
        <Link href={`/${slug}/links`} className="q-rail-item" aria-current="page" aria-label={t(L, "link.console.rail.links")} title={t(L, "link.console.rail.links")}><LkIcon name="link" /></Link>
        <div className="q-rail-spacer" />
        <a className="q-rail-item lk-to-quiry" href={`${quiry}/console/${slug}/inbox`} title={t(L, "link.console.rail.inboxTitle")} aria-label={t(L, "link.console.rail.toInbox")}><Icon name="inbox" /></a>
        {formOn && <a className="q-rail-item lk-to-form" href={`${formBaseUrl()}/${slug}`} title={t(L, "link.console.rail.formTitle")} aria-label={t(L, "link.console.rail.toForm")}><Icon name="form" /></a>}
        {servicesOn(ctx.workspace.settings).send && ctx.can("send.read") && <a className="q-rail-item q-rail-doc q-rail-send" href={`${sendBaseUrl()}/${slug}`} title={t(L, "send.rail.tip")} aria-label={t(L, "send.rail.go")}><Icon name="send" /></a>}
        <ConsoleHelpButton label={t(L, "console.shell.contactProofer")} unreadLabel={t(L, "console.shell.contactProoferUnread")} spot="console-rail" className="q-rail-item q-rail-doc" />
        <a className="q-rail-item q-rail-doc" href={`${quiry}${L === "en" ? "/en/docs" : "/docs"}`} target="_blank" rel="noopener" title={t(L, "console.shell.manual")} aria-label={t(L, "console.shell.manual")}><Icon name="book" /></a>
        {/* 휴대폰 아래 탭 전용: 앱(quiry 패밀리) */}
        <a className="q-rail-item q-rail-m" href={`${quiry}/family`} aria-label={t(L, "app.nav.family")}><Icon name="grid" /><span className="q-rail-label" aria-hidden="true">{t(L, "app.nav.family")}</span></a>
        <a className="lk-me" href={`${quiry}/console/${slug}/settings/profile`} title={t(L, "console.shell.profile")} aria-label={t(L, "console.shell.accountButton", { name: me })}><Avatar who={ctx.account} label={me} /></a>
      </nav>
      <div className="qc-main">{children}</div>
      <ToastHost />
    </div>
  );
}
