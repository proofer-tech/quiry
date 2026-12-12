import Link from "next/link";
import { currentUser } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { servicesOn } from "@/lib/services-on";
import { mergeTheme, themeCss } from "@/lib/theme";
import { baseUrl, formBaseUrl, leadBaseUrl, linkBaseUrl } from "@/lib/base-url";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import ConsoleHelpButton from "@/components/console/ConsoleHelpButton";
import type { Metadata } from "next";
import { sendCtx, sendTemplate } from "../title";
import "@/styles/q-base.css";
import "@/components/console/console.css";
import "../send.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return { title: sendTemplate("ko") };
  return { title: sendTemplate((await sendCtx((await params).ws)).locale) };
}

// quiry 센드 콘솔 틀(시안 News* 보드의 레일): 워크스페이스 로고, 센드(주황), 아래쪽에 quiry 받은 문의(파랑), quiry 폼(청록), quiry 링크(하늘), 프루퍼에 문의하기, 매뉴얼, 내 계정.
// 로그인 이동은 각 화면이 next 를 알고 있으므로 여기서는 로그인한 경우에만 멤버 검사를 한다.
export default async function SendConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  if (!(await currentUser())) return children;
  const ctx = await sendCtx(ws);
  const L = ctx.locale;
  const theme = mergeTheme(ctx.workspace.theme);
  const me = ctx.account.name ?? ctx.account.email;
  const slug = ctx.workspace.slug;
  const quiry = baseUrl();
  return (
    <div className="qc sd-console">
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ":root") }} />
      <nav className="q-rail" aria-label={t(L, "send.console.rail.label")}>
        <Link href={`/${slug}`} className="q-rail-logo" aria-label={t(L, "send.console.rail.logo", { workspace: ctx.workspace.name })} title={ctx.workspace.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt="" /> : <span aria-hidden="true">{(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)}</span>}
        </Link>
        <Link href={`/${slug}`} className="q-rail-item" aria-current="page" aria-label={t(L, "send.rail.go")} title={t(L, "send.rail.tip")}><Icon name="send" /></Link>
        <div className="q-rail-spacer" />
        <a className="q-rail-item q-rail-lead" href={`${leadBaseUrl()}/${slug}`} title={t(L, "lead.rail.tip")} aria-label={t(L, "lead.rail.go")}><Icon name="contacts" /></a>
        <a className="q-rail-item sd-to-quiry" href={`${quiry}/console/${slug}/inbox`} title={t(L, "console.inbox.title")} aria-label={t(L, "form.rail.toInbox")}><Icon name="inbox" /></a>
        <a className="q-rail-item sd-to-form" href={`${formBaseUrl()}/${slug}`} title={t(L, "console.shell.toFormTip")} aria-label={t(L, "console.shell.toForm")}><Icon name="form" /></a>
        {servicesOn(ctx.workspace.settings).link && <a className="q-rail-item sd-to-link" href={`${linkBaseUrl()}/${slug}/links`} title={t(L, "link.rail.tip")} aria-label={t(L, "link.rail.go")}><Icon name="chain" /></a>}
        <ConsoleHelpButton label={t(L, "console.shell.contactProofer")} unreadLabel={t(L, "console.shell.contactProoferUnread")} spot="console-rail" className="q-rail-item q-rail-doc" />
        <a className="q-rail-item q-rail-doc" href={`${quiry}${L === "en" ? "/en/docs" : "/docs"}`} target="_blank" rel="noopener" title={t(L, "console.shell.manual")} aria-label={t(L, "console.shell.manual")}><Icon name="book" /></a>
        {/* 휴대폰 아래 탭 전용: 앱(quiry 패밀리) */}
        <a className="q-rail-item q-rail-m" href={`${quiry}/family`} aria-label={t(L, "app.nav.family")}><Icon name="grid" /><span className="q-rail-label" aria-hidden="true">{t(L, "app.nav.family")}</span></a>
        <a className="sd-me" href={`${quiry}/console/${slug}/settings/profile`} title={t(L, "console.shell.profile")} aria-label={t(L, "console.shell.accountButton", { name: me })}><Avatar who={ctx.account} label={me} /></a>
      </nav>
      <div className="qc-main">{children}</div>
    </div>
  );
}
