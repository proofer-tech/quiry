import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { listLinks, valueSuggestions, type LinkListQuery } from "@/lib/link-data";
import { domainOf, isUtm, linkPrefill, shortDest } from "@/lib/link-utm";
import { linkBaseUrl } from "@/lib/base-url";
import { CopyShort, ListTools, NewLinkButton } from "../../ListParts";
import QrButton from "../../QrButton";
import LkIcon, { Favicon } from "../../LkIcon";
import { monthDay } from "../../fmt";
import { linkCtx } from "../../title";
import { hasFeature } from "@/lib/plan-table";
import { rpc } from "@/lib/db";
import CreditCost from "@/components/CreditCost";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  return { title: t((await linkCtx((await params).ws)).locale, "link.console.list.docTitle") };
}

const PER = 20;
const pick = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);

// 링크 목록(시안 LinkList). 기간은 클릭, 방문자, 이어진 고객 숫자의 범위다(기본 최근 30일)
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ws } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}/links`)}`);
  const ctx = await linkCtx(ws);
  await requirePermission(ctx, "link.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  const manage = ctx.can("link.manage") && !ctx.workspace.locked_at; // 잠긴 워크스페이스는 읽기만(폼 콘솔과 같다)
  const f = {
    q: typeof sp.q === "string" ? sp.q.slice(0, 200) : "",
    from: pick(sp.from, ["all", "manual", "form"] as const, "all"),
    period: pick(sp.period, ["7", "30", "90", "all"] as const, "30"),
    sort: pick(sp.sort, ["recent", "clicks", "contacts"] as const, "recent"),
  } satisfies LinkListQuery;
  const [items, sugg] = await Promise.all([listLinks(ctx.workspace.id, f), manage ? valueSuggestions(ctx.workspace.id) : Promise.resolve({})]);
  const pages = Math.max(1, Math.ceil(items.length / PER));
  const page = Math.min(Math.max(1, Number(sp.page) || 1), pages);
  const rows = items.slice((page - 1) * PER, page * PER);
  const href = (n: number) => {
    const u = new URLSearchParams();
    if (f.q) u.set("q", f.q);
    if (f.from !== "all") u.set("from", f.from);
    if (f.period !== "30") u.set("period", f.period);
    if (f.sort !== "recent") u.set("sort", f.sort);
    if (n > 1) u.set("page", String(n));
    const s = u.toString();
    return `/console/${slug}/links${s ? `?${s}` : ""}`;
  };
  const filtered = !!f.q || f.from !== "all";
  const free = !hasFeature(ctx.workspace, "link_no_interstitial");
  // 크레딧 0 이면 바로 이동 링크가 3초 화면으로 돌아간다(서버의 링크 이동이 같은 값으로 판정한다). 한도 없는 플랜은 null
  const out = !free && (await rpc<number | null>("credit_available", { p_ws: ctx.workspace.id }).catch(() => null)) === 0;

  return (
    <div className="lk-shell">
      <header className="lk-top">
        <span className="lk-prod"><LkIcon name="link" /><span>{t(L, "link.console.product")}</span></span><span className="lk-vsep" />
        <span className="lk-muted">{ctx.workspace.name}</span>
      </header>
      <main className="lk-content"><div className="lk-wrap">
        <header className="lk-head">
          <div><h1>{t(L, "link.console.list.title")}</h1><p className="lk-sub">{t(L, "link.console.list.sub")}</p></div>
          {manage && <NewLinkButton locale={L} ws={slug} partner={!free} suggestions={sugg} prefill={sp.new === "1" ? linkPrefill(sp.url) ?? undefined : undefined} />}
        </header>
        {free && (
          <div className="lk-note"><LkIcon name="info" /><span>{t(L, "link.console.list.free")} <a className="lk-link" href={`${linkBaseUrl()}/#pricing`}>{t(L, "link.console.list.freeMore")}</a></span></div>
        )}
        {out && (
          <div className="lk-note warn" role="status"><LkIcon name="alert" /><span className="nt"><b>{t(L, "link.console.list.out.title")}</b>{t(L, "link.console.list.out.a")}<CreditCost n={1} locale={L} />{t(L, "link.console.list.out.b")}</span><a className="lk-btn xs" href={`/console/${slug}/settings/plan#charge`}>{t(L, "link.console.list.out.charge")}</a></div>
        )}
        <ListTools locale={L} q={f.q} from={f.from} period={f.period} sort={f.sort} />
        <div className="lk-list" role="table" aria-label={t(L, "link.console.list.table")}>
          <div className="lk-row hd" role="row">
            <span role="columnheader" /><span role="columnheader">{t(L, "link.console.list.col.link")}</span><span role="columnheader">{t(L, "link.console.list.col.clicks")}</span>
            <span role="columnheader">{t(L, "link.console.list.col.visitors")}</span><span role="columnheader">{t(L, "link.console.list.col.contacts")}</span>
            <span role="columnheader">{t(L, "link.console.list.col.created")}</span><span role="columnheader" />
          </div>
          {rows.map((l) => {
            const dom = domainOf(l.target_url);
            const utm = l.params.filter(([k, v]) => isUtm(k) && v && ["utm_source", "utm_medium", "utm_campaign"].includes(k));
            return (
              <div key={l.id} className={`lk-row${l.status === "paused" ? " off" : ""}`} role="row">
                <span className="lk-ic" role="cell"><Favicon src={l.favicon} title={l.favicon ? t(L, "link.console.fav.of", { domain: dom }) : t(L, "link.console.fav.none")} /></span>
                <span className="lk-ttl" role="cell">
                  <span className="l1"><Link prefetch={false} className="lk-name lk-stretch" href={`/console/${slug}/links/${l.id}`}>{l.name}</Link>
                    {l.status === "paused" && <span className="lk-from paused">{t(L, "link.console.chip.paused")}</span>}
                    {out && l.skip_screen && <span className="lk-from paused">{t(L, "link.console.chip.screenBack")}</span>}</span>
                  <span className="l2"><span className="lk-dest">{shortDest(l.target_url)}</span>
                    {l.form_id ? <span className="lk-from f">{t(L, "link.console.chip.form")}</span> : utm.map(([k, v]) => <span key={k} className="lk-utm">{v}</span>)}</span>
                </span>
                <span className="n lk-num" role="cell">{l.clicks}</span>
                <span className="n lk-num" role="cell">{l.visitors}</span>
                <span className="n lk-num" role="cell">{l.contacts || "-"}</span>
                <span className="n d" role="cell">{monthDay(l.created_at, L)}</span>
                <span className="lk-acts" role="cell">
                  <CopyShort locale={L} short={l.short} />
                  <QrButton locale={L} ws={slug} id={l.id} hash={l.hash} short={l.short} qrLogo={l.qr_logo} manage={manage} variant="row" />
                </span>
              </div>
            );
          })}
          {!rows.length && <p className="lk-empty">{t(L, filtered ? "link.console.list.emptyFiltered" : "link.console.list.empty")}</p>}
        </div>
        <nav className="lk-foot" aria-label={t(L, "link.console.list.pages")}>
          <span className="lk-num">{items.length ? t(L, "link.console.list.count", { total: items.length, from: (page - 1) * PER + 1, to: (page - 1) * PER + rows.length }) : t(L, "link.console.list.countZero")}</span>
          {pages > 1 && (
            <div className="lk-pg">
              {page > 1 ? <Link className="lk-pb" aria-label={t(L, "link.console.list.prev")} href={href(page - 1)}><LkIcon name="left" /></Link> : <span className="lk-pb" aria-label={t(L, "link.console.list.prev")} aria-disabled="true"><LkIcon name="left" /></span>}
              {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1).map((n) => (
                <Link key={n} className="lk-pb lk-num" href={href(n)} aria-current={n === page ? "page" : undefined}>{n}</Link>
              ))}
              {page < pages ? <Link className="lk-pb" aria-label={t(L, "link.console.list.next")} href={href(page + 1)}><LkIcon name="right" /></Link> : <span className="lk-pb" aria-label={t(L, "link.console.list.next")} aria-disabled="true"><LkIcon name="right" /></span>}
            </div>
          )}
        </nav>
      </div></main>
    </div>
  );
}
