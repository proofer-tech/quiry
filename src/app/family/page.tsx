import type { Metadata } from "next";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { db } from "@/lib/db";
import { isLocale, t, type Locale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { baseUrl, chatBaseUrl, formBaseUrl, leadBaseUrl, linkBaseUrl, sendBaseUrl } from "@/lib/base-url";
import { APP_ORDER, ALWAYS_ON, canToggle, type AppId } from "@/lib/app-favorites";
import { readFavorites } from "@/lib/app-favorites-data";
import { servicesOn } from "@/lib/services-on";
import { DEFAULT_THEME, mergeTheme, themeCss } from "@/lib/theme";
import Icon from "@/components/console/Icon";
import AppRail from "@/components/console/AppRail";
import NavLink from "@/components/console/NavLink";
import { Popover } from "@/components/console/Popover";
import Avatar from "@/components/console/Avatar";
import FamilyApps, { type PortalApp } from "./FamilyApps";
import "@/styles/q-base.css";
import "@/components/console/console.css";
import "./family.css";

export const dynamic = "force-dynamic";

async function pageLocale(): Promise<Locale> {
  const c = (await cookies()).get("q_locale")?.value;
  return isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: t(await pageLocale(), "family.title"), alternates: { canonical: `${baseUrl()}/family` } };
}

// 앱 색은 랜딩 패밀리 구역(FamilySection)과 같다. 고객 보라, 문의 파랑, 폼 청록, 링크 하늘, 센드 주황
const LOOK: Record<AppId, { bg: string; fg: string }> = {
  lead: { bg: "#F3EEFF", fg: "#6D28D9" }, inbox: { bg: "#EEF2FF", fg: "#344FE0" }, form: { bg: "#E8F6F7", fg: "#0E7581" },
  link: { bg: "#E6F4FC", fg: "#0A7BC4" }, send: { bg: "#FFF1E8", fg: "#C2410C" },
};
const ICON: Record<AppId, string> = { lead: "contacts", inbox: "inbox", form: "form", link: "chain", send: "send" };

// 앱 주소. slug 가 있으면 그 워크스페이스의 앱 첫 화면, 없으면(방문자) 서비스 주소
function appUrl(id: AppId, slug?: string): string {
  const s = slug ? `/${slug}` : "/";
  switch (id) {
    case "lead": return `${leadBaseUrl()}${s}`;
    case "inbox": return slug ? `${chatBaseUrl()}/console/${slug}/inbox` : `${chatBaseUrl()}/`;
    case "form": return `${formBaseUrl()}${s}`;
    case "link": return `${linkBaseUrl()}${slug ? `/${slug}/links` : "/"}`;
    case "send": return `${sendBaseUrl()}${s}`;
  }
}
const hostOf = (id: AppId) => new URL(appUrl(id)).host;

// 들어갈 워크스페이스: 마지막에 연 곳이 내 것이고 열려 있으면 그곳, 아니면 이름순 첫 번째 열린 곳
async function pickSlug(accountId: string): Promise<string | null> {
  const mem = await db().from("memberships").select("workspace_id").eq("account_id", accountId).eq("status", "active");
  const ids = (mem.data ?? []).map((m) => m.workspace_id as string);
  const q = db().from("workspaces").select("slug").is("deleted_at", null).is("locked_at", null).order("name");
  const { data } = await (ids.length ? q.or(`owner_account_id.eq.${accountId},id.in.(${ids.join(",")})`) : q.eq("owner_account_id", accountId));
  const slugs = ((data ?? []) as { slug: string }[]).map((w) => w.slug);
  const last = (await cookies()).get("q_last_ws")?.value;
  return last && slugs.includes(last) ? last : slugs[0] ?? null;
}

// quiry 패밀리 포털(시안 FamilyPortal, FamilyPortalPublic): 같은 주소를 로그인 여부로 나눈다. 로그인하지 않아도 열린다(로그인 강제 이동 없음).
export default async function FamilyPortal() {
  const user = await currentUser();
  const slug = user ? await pickSlug(user.id) : null;
  const ctx = slug ? await requireAccount(slug, "/family") : null;
  const L: Locale = ctx?.locale ?? (await pageLocale());
  const favorites = ctx ? await readFavorites(ctx.workspace.id, ctx.account.id, ctx.workspace.settings) : [];
  const on = servicesOn(ctx?.workspace.settings);

  const apps: PortalApp[] = APP_ORDER.map((id) => ({
    id, name: t(L, `family.app.${id}`), desc: t(L, `family.desc.${id}`), icon: <Icon name={ICON[id]} />, ...LOOK[id], host: hostOf(id),
    href: ctx ? (id !== "lead" && id !== "inbox" && !on[id] ? `${baseUrl()}/console/${ctx.workspace.slug}/settings/integrations?app=family` : appUrl(id, ctx.workspace.slug)) : appUrl(id),
    ...(ctx ? { status: id === "lead" || id === "inbox" ? "base" as const : on[id as "form"] ? "on" as const : "off" as const, fav: favorites.includes(id), locked: !canToggle(id) } : {}),
  }));
  const text = {
    base: t(L, "family.status.base"), on: t(L, "family.status.on"), off: t(L, "family.status.off"), open: t(L, "family.open"), enable: t(L, "family.enable"), more: t(L, "family.more"),
    lock: t(L, "family.fav.lock"), add: t(L, "family.fav.add"), remove: t(L, "family.fav.remove"), addTip: t(L, "family.fav.addTip"), removeTip: t(L, "family.fav.removeTip"), fail: t(L, "family.fav.fail"),
  };
  const hero = (
    <div className="fp-hero">
      <small>{t(L, "family.kicker")}</small>
      <h1>{t(L, "family.h1")}</h1>
      <p>{t(L, "family.lead")}</p>
    </div>
  );
  const list = <FamilyApps ws={ctx?.workspace.slug} apps={apps} text={text} label={t(L, "family.apps")} />;

  // 방문자: 같은 주소, 상단 로그인과 무료로 시작하기
  if (!ctx) {
    return (
      <div className="fp pub" lang={L}>
        <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
        <header className="fp-top">
          <Link className="fp-wm" href="/"><i aria-hidden="true">q</i>{t(L, "family.title")}</Link>
          <span className="fp-sp" />
          <Link className="fp-btn out sm" href="/login?next=%2Ffamily">{t(L, "family.login")}</Link>
          <Link className="fp-btn sm" href="/login">{t(L, "family.start")}</Link>
        </header>
        <main className="fp-wrap">
          {hero}
          {list}
          <div className="fp-cta"><div><b>{t(L, "family.cta.title")}</b><p>{t(L, "family.cta.body")}</p></div><Link className="fp-btn" href="/login">{t(L, "family.start")}</Link></div>
        </main>
      </div>
    );
  }

  // 멤버: 콘솔 레일(즐겨찾기, 앱 버튼 위에 고정)과 함께. 즐겨찾기는 서버가 그리므로 별을 바꾸면 바로 따라 바뀐다.
  const w = ctx.workspace, theme = mergeTheme(w.theme), me = ctx.account.name ?? ctx.account.email, profile = `/console/${w.slug}/settings/profile?app=family`;
  return (
    <div className="qc fp" lang={L}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ":root") }} />
      <nav className="q-rail" aria-label={t(L, "family.rail.label")}>
        <Link href={`${baseUrl()}/family`} className="q-rail-logo" aria-label={t(L, "console.shell.logoLabel", { workspace: w.name })} title={w.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt="" /> : <span aria-hidden="true">{(theme.name ?? w.name ?? "q").slice(0, 1)}</span>}
        </Link>
        <Link className="q-rail-item" href={`${baseUrl()}/family`} aria-current="page" title={t(L, "family.rail.homeLabel")} aria-label={t(L, "family.rail.homeLabel")}><Icon name="home" /></Link>
        <div className="q-rail-spacer" />
        <AppRail forceInbox current={null} L={L} ws={w} account={ctx.account.id} settings={w.settings} can={ctx.can} />
        {/* 콘솔 레일과 같은 프로필: 767 이하는 내 정보로 바로 가는 탭, 그 위는 아바타와 내 정보 팝오버 */}
        <NavLink href={profile} match={`/console/${w.slug}/settings`} label={t(L, "console.shell.profile")} locale={L} mobile><Avatar who={ctx.account} label={me} /></NavLink>
        <Popover className="q-me" summary={<summary aria-label={t(L, "console.shell.accountButton", { name: me })} aria-haspopup="menu">
            <Avatar who={ctx.account} label={me} />
          </summary>}>
          <div className="q-pop" role="menu" aria-label={t(L, "console.shell.accountMenu")}>
            <div className="q-me-head">
              <Avatar who={ctx.account} label={me} size="" />
              <span className="q-me-who"><b>{me}</b><span>{ctx.account.email}</span><span>{ctx.isOwner ? t(L, "console.shell.workspaceOwner", { workspace: w.name }) : w.name}</span></span>
            </div>
            <div className="q-me-sep" role="separator" />
            <Link className="q-me-item" role="menuitem" href={profile}><Icon name="user" />{t(L, "console.shell.profile")}<span className="ch"><Icon name="link" /></span></Link>
            <form action="/auth/logout" method="post"><button className="q-me-item" role="menuitem"><Icon name="logout" />{t(L, "console.shell.logout")}</button></form>
          </div>
        </Popover>
      </nav>
      <div className="qc-main">
        <div className="fp-card">
          <div className="fp-wrap">
            {hero}
            {list}
            <p className="fp-note">{t(L, "family.note.a")}<Link href={`/console/${w.slug}/settings/integrations?app=family`}>{t(L, "family.note.link")}</Link>{t(L, "family.note.b")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
