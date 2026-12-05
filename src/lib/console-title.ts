import "server-only";
import { cache } from "react";
import type { Metadata } from "next";
import { requireAccount, type ConsoleCtx } from "./console-auth";
import { t } from "./i18n";
import { visibleSites } from "./settings/sites";

// 콘솔 화면 제목(문서 페이지-제목.md): 콘솔 레이아웃의 템플릿 '%s - quiry' 가 브랜드를 붙이므로 여기서는 앞부분만 만든다.
// 제목을 못 만들어도 화면은 떠야 해서 실패(리다이렉트 포함)는 삼키고 기본 제목에 맡긴다. 리다이렉트는 레이아웃과 화면이 처리한다.
// 화면도 같은 함수로 ctx 를 받으면 한 요청 안에서 인증과 조회를 한 번만 한다(next 가 같을 때)
const ctxOf = cache((ws: string, next?: string) => requireAccount(ws, next));
const siteName = cache(async (ws: string, site: string) => (await visibleSites(await ctxOf(ws))).find((s) => s.key === site)?.name ?? null);

type P = { ws: string; site?: string };

async function build(ws: string, next: string | undefined, f: (ctx: ConsoleCtx) => Promise<string | null | undefined> | string | null | undefined): Promise<Metadata> {
  try {
    const title = await f(await ctxOf(ws, next));
    return title ? { title } : {};
  } catch { return {}; }
}

/** 고정 화면 이름(i18n 키)으로 제목을 만든다. 설정이면 '설정: {키}' */
export const consoleTitle = (key: string, settings = false) => async ({ params }: { params: Promise<P> }): Promise<Metadata> =>
  build((await params).ws, undefined, (c) => settings ? `${t(c.locale, "settings.nav.title")}: ${t(c.locale, key)}` : t(c.locale, key));

/** 사이트 설정 탭: '설정: {사이트 이름} {탭}' */
export const siteSettingsTitle = (tabKey: string) => async ({ params }: { params: Promise<P> }): Promise<Metadata> => {
  const { ws, site } = await params;
  return build(ws, undefined, async (c) => {
    const name = await siteName(ws, site!);
    return name ? `${t(c.locale, "settings.nav.title")}: ${name} ${t(c.locale, tabKey)}` : null;
  });
};

/** 대상 이름이 앞에 오는 제목: '{화면}: {이름}' (이름은 화면이 이미 읽는 값). 이름이 없으면 화면 이름만 */
export const namedTitle = (ws: string, next: string, screenKey: string, name: (ctx: ConsoleCtx) => Promise<string | null | undefined>) =>
  build(ws, next, async (c) => { const n = await name(c); return n ? `${t(c.locale, screenKey)}: ${n}` : t(c.locale, screenKey); });

export { ctxOf as consoleCtx };
