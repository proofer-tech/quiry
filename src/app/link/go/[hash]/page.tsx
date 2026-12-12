import type { Metadata } from "next";
import { cache } from "react";
import { headers, cookies } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { linkByHash, refreshLinkMeta } from "@/lib/link-data";
import { buildTarget, domainOf } from "@/lib/link-utm";
import { isLocale, t, type Locale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import LinkVisit from "@/components/link/LinkVisit";
import { GLOBE } from "@/components/link/LinkWordmark";
import GoNow from "./GoNow";

export const dynamic = "force-dynamic";
const load = cache(async (hash: string) => {
  const link = await linkByHash(hash);
  return link && !link.deleted_at && link.status === "active" ? link : null;
});
const localeOf = async () => {
  const ck = (await cookies()).get("q_locale")?.value;
  return isLocale(ck) ? ck : anonLocale((await headers()).get("accept-language"));
};
const titleOf = (L: Locale, siteName: string | null) => (siteName ? t(L, "link.go.title", { site: siteName, ro: ro(siteName) }) : t(L, "link.go.titleNoSite"));

export async function generateMetadata({ params }: { params: Promise<{ hash: string }> }): Promise<Metadata> {
  const link = await load((await params).hash);
  return { title: { absolute: titleOf(await localeOf(), link?.site_name ?? null) }, robots: { index: false, follow: false }, referrer: "no-referrer-when-downgrade" };
}

// 한국어 조사 '로/으로': 받침이 있고 ㄹ 받침이 아니면 '으로'
function ro(name: string) {
  const c = name.trim().charCodeAt(name.trim().length - 1) - 0xac00;
  if (c < 0 || c > 11171) return "로";
  const j = c % 28;
  return j !== 0 && j !== 8 ? "으로" : "로";
}

// 링크 이동 화면(시안 LinkGo, LinkGoDesktop): 3초 뒤 자동 이동, 바로 가기. proxy.ts 가 클릭을 기록하고 c=<클릭 id> 를 붙여 이리로 다시 쓴다.
// Partner 가 '바로'로 둔 링크는 x-link-wait: 0 으로 와서 같은 화면에서 곧바로 넘긴다(대기 문구와 진행 막대는 뺀다).
// 제목의 사이트 이름은 도착 페이지 og:site_name 캐시, 없으면 '링크로 이동하고 있어요'(도메인이나 <title> 은 쓰지 않는다). Free 안내 문구는 넣지 않는다.
export default async function LinkGo({ params, searchParams }: { params: Promise<{ hash: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { hash } = await params;
  const sp = await searchParams;
  const link = await load(hash);
  if (!link) notFound();
  const c = typeof sp.c === "string" && /^[A-Za-z0-9]{10,16}$/.test(sp.c) ? sp.c : null;
  const extra = Object.entries(sp).flatMap(([k, v]) => (k === "c" || k === "q" || k === "qlk" || typeof v !== "string" ? [] : [[k, v] as [string, string]]));
  const url = buildTarget(link.target_url, [...link.params, ...extra.filter(([k]) => !link.params.some((p) => p[0] === k))], c);
  const L = await localeOf();
  const now = (await headers()).get("x-link-wait") === "0";
  after(() => refreshLinkMeta(link)); // 사이트 이름과 파비콘이 없거나 오래됐으면 응답 뒤에 다시 받는다
  const domain = domainOf(link.target_url);
  const icon = link.favicon ?? GLOBE;
  const title = titleOf(L, link.site_name);
  return (
    <LinkVisit L={L} kind="go" icon={icon}>
      <meta httpEquiv="refresh" content={`${now ? 0 : 4};url=${url}`} />
      <h1>{title}</h1>
      <span className="lv-host"><img src={icon} alt="" />{domain}</span>
      {!now && <span className="lv-prog" role="progressbar" aria-label={t(L, "link.go.progress")} aria-valuemin={0} aria-valuemax={100}><i /></span>}
      <GoNow url={url} label={t(L, "link.go.now")} wait={now ? 0 : 3000} />
      {!now && <p className="lv-note">{t(L, "link.go.auto")}</p>}
    </LinkVisit>
  );
}
