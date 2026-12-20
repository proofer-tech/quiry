import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t, type Locale } from "@/lib/i18n";
import { db, must } from "@/lib/db";
import { avatarView } from "@/lib/avatar";
import { getLink, linkStats, recentClicks, refIcons, valueSuggestions } from "@/lib/link-data";
import { domainOf, shortDest, REQUIRED } from "@/lib/link-utm";
import { baseUrl, shortUrl } from "@/lib/base-url";
import { skipScreenOf } from "@/lib/brand";
import { hasFeature } from "@/lib/plan-table";
import { BreakdownCard, DetailActions, type BrkRow } from "../../../DetailParts";
import LkIcon, { Favicon } from "../../../LkIcon";
import { linkCtx } from "../../../title";
import { browserName, clickTime, countryName, deviceName, monthDay } from "../../../fmt";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string; id: string }> }): Promise<Metadata> {
  const { ws, id } = await params;
  if (!(await currentUser()) || !/^[0-9a-f-]{36}$/i.test(id)) return {};
  const ctx = await linkCtx(ws);
  const link = await getLink(ctx.workspace.id, id);
  return link && ctx.can("link.read") ? { title: link.name || link.hash } : {};
}

// 상위 몇 줄로 줄이고 나머지는 '그 밖' 한 줄로 묶는다. 막대 길이는 전체 클릭에 대한 몫
function topRows(list: { v: string; n: number }[], label: (v: string) => string, L: Locale, icon?: (v: string) => string | undefined): BrkRow[] {
  const total = list.reduce((s, r) => s + Number(r.n), 0) || 1;
  const pct = (n: number) => Math.max(1, Math.round((n / total) * 100));
  const head = list.length > 4 ? list.slice(0, 3) : list;
  const rows: BrkRow[] = head.map((r) => ({ label: label(r.v), n: Number(r.n), w: pct(Number(r.n)), icon: icon?.(r.v) }));
  if (list.length > 4) { const n = list.slice(3).reduce((s, r) => s + Number(r.n), 0); rows.push({ label: t(L, "link.console.detail.other"), n, w: pct(n) }); }
  return rows;
}
const kstDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });

// 링크 상세(시안 LinkDetail): 제목은 링크 이름, 짧은 주소는 그 아래 작은 줄
export default async function Page({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}/links/${id}`)}`);
  const ctx = await linkCtx(ws);
  await requirePermission(ctx, "link.read");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const link = await getLink(ctx.workspace.id, id);
  if (!link) notFound();
  const L = ctx.locale, slug = ctx.workspace.slug;
  const manage = ctx.can("link.manage") && !ctx.workspace.locked_at; // 잠긴 워크스페이스는 읽기만(폼 콘솔과 같다)
  const [stats, clicks, sugg] = await Promise.all([linkStats(link.id), recentClicks(ctx.workspace.id, link.id, 50), manage ? valueSuggestions(ctx.workspace.id) : Promise.resolve({})]);
  const cids = [...new Set(clicks.map((c) => c.contact_id).filter(Boolean))] as string[];
  const contacts = cids.length
    ? must(await db().from("contacts").select("id,name,avatar_animal,avatar_color").eq("workspace_id", ctx.workspace.id).in("id", cids)) as { id: string; name: string | null; avatar_animal: string | null; avatar_color: string | null }[]
    : [];
  const byId = new Map(contacts.map((c) => [c.id, c]));

  const short = shortUrl(link.hash);
  const dom = domainOf(link.target_url);
  const utm = REQUIRED.map((k) => link.params.find((p) => p[0] === k)?.[1]).filter(Boolean) as string[];
  const partner = hasFeature(ctx.workspace, "link_no_interstitial");
  const viaScreen = !skipScreenOf(ctx.workspace, link); // 기본은 3초 이동 화면을 거친다. Business 가 이 링크에서 껐을 때만 바로 이동
  const unknown = t(L, "link.console.detail.unknown");
  const daily = stats.daily ?? [];
  const max = Math.max(1, ...daily.map((d) => Number(d.n)));
  const made = kstDay(link.created_at);
  const dayIso = (d: string) => `${d}T12:00:00+09:00`;

  const top = stats.top;
  // 리퍼러 아이콘은 그 도메인의 실제 파비콘(link_ref_icons 캐시, 처음 보는 도메인은 응답 뒤에 받는다). 못 받으면 회색 지구
  const refs = await refIcons([...top.ref.map((r) => r.v), ...clicks.map((c) => c.referrer_domain ?? "")], (job) => after(job));
  const refIcon = (v: string) => (!v ? "globe" : refs.get(v) ?? (link.favicon && v.replace(/^www\./, "") === dom ? link.favicon : "globe"));

  return (
    <div className="lk-shell">
      <header className="lk-top">
        <span className="lk-prod"><LkIcon name="link" /><span>{t(L, "link.console.product")}</span></span><span className="lk-vsep" />
        <span className="lk-muted">{ctx.workspace.name}</span>
      </header>
      <main className="lk-content"><div className="lk-wrap">
        <Link className="lk-back" href={`/console/${slug}/links`}><LkIcon name="left" />{t(L, "link.console.detail.back")}</Link>
        <div className="lk-dh">
          <span className="lk-ic"><Favicon src={link.favicon} big title={link.favicon ? t(L, "link.console.fav.of", { domain: dom }) : t(L, "link.console.fav.none")} /></span>
          <div className="t">
            <h1>{link.name}
              {viaScreen && <span className="lk-chip memo">{t(L, "link.console.chip.free")}</span>}
              {link.status === "paused" && <span className="lk-chip">{t(L, "link.console.chip.paused")}</span>}
              {link.form_id && <span className="lk-from f">{t(L, "link.console.chip.form")}</span>}</h1>
            <div className="u"><span className="lk-dest">{`${short.replace(/^https?:\/\//, "")} · ${shortDest(link.target_url)}`}</span>
              {utm.map((v, i) => <span key={i} className="lk-utm">{v}</span>)}</div>
          </div>
          <DetailActions locale={L} ws={slug} link={{ id: link.id, name: link.name, target_url: link.target_url, params: link.params, skip_screen: link.skip_screen }} hash={link.hash} short={short}
            status={link.status} qrLogo={link.qr_logo} manage={manage} partner={partner} suggestions={sugg} />
        </div>
        <div className="lk-kpis">
          <div className="lk-kpi"><small>{t(L, "link.console.detail.kpi.clicks")}</small><b className="lk-num">{stats.clicks}</b><span className={stats.clicks_7d ? "up" : undefined}>{t(L, "link.console.detail.kpi.clicks7", { n: stats.clicks_7d })}</span></div>
          <div className="lk-kpi"><small>{t(L, "link.console.detail.kpi.visitors")}</small><b className="lk-num">{stats.visitors}</b><span>{t(L, "link.console.detail.kpi.visitorsHint")}</span></div>
          <div className="lk-kpi"><small>{t(L, "link.console.detail.kpi.contacts")}</small><b className="lk-num">{stats.contacts}</b><span>{t(L, "link.console.detail.kpi.contactsHint")}</span></div>
          <div className="lk-kpi"><small>{t(L, "link.console.detail.kpi.received")}</small><b className="lk-num">{Number(stats.conversations) + Number(stats.forms)}</b><span>{t(L, "link.console.detail.kpi.receivedHint", { c: stats.conversations, f: stats.forms })}</span></div>
        </div>
        <div className="lk-card"><h3>{t(L, "link.console.detail.daily")} <small>{t(L, "link.console.detail.dailySub")}</small></h3>
          <div className="lk-bars">{daily.map((d) => {
            const label = t(L, "link.console.detail.bar", { day: monthDay(dayIso(d.day), L), n: d.n });
            return <i key={d.day} className={d.day < made ? "lo" : undefined} style={{ height: `${Math.round((Number(d.n) / max) * 100)}%` }} title={label} aria-label={label} />;
          })}</div>
          {daily.length > 0 && <div className="lk-bx"><span>{monthDay(dayIso(daily[0].day), L)}</span><span>{monthDay(dayIso(daily[Math.floor(daily.length / 2)].day), L)}</span><span>{t(L, "link.console.detail.today")}</span></div>}
        </div>
        <div className="lk-g3">
          <BreakdownCard title={t(L, "link.console.detail.ref")} empty={t(L, "link.console.detail.brkEmpty")} tabs={[
            { label: t(L, "link.console.detail.ref.site"), rows: topRows(top.ref, (v) => v || t(L, "link.console.detail.ref.direct"), L, refIcon) },
            { label: t(L, "link.console.detail.ref.utm"), rows: topRows(top.utm, (v) => v || unknown, L) },
          ]} />
          <BreakdownCard title={t(L, "link.console.detail.device")} empty={t(L, "link.console.detail.brkEmpty")} tabs={[
            { label: t(L, "link.console.detail.device.device"), rows: topRows(top.device, (v) => deviceName(v, L), L) },
            { label: t(L, "link.console.detail.device.browser"), rows: topRows(top.browser, (v) => browserName(v, L), L) },
          ]} />
          <BreakdownCard title={t(L, "link.console.detail.region")} empty={t(L, "link.console.detail.brkEmpty")} tabs={[
            { label: t(L, "link.console.detail.region.city"), rows: topRows(top.city, (v) => v || unknown, L) },
            { label: t(L, "link.console.detail.region.country"), rows: topRows(top.country, (v) => countryName(v, L), L) },
          ]} />
        </div>
        <div className="lk-card"><h3>{t(L, "link.console.detail.log")} <small>{t(L, "link.console.detail.logSub")}</small></h3>
          {clicks.length ? (
            <div className="lk-tblw"><table className="lk-tbl"><thead><tr>
              <th>{t(L, "link.console.detail.col.at")}</th><th>{t(L, "link.console.detail.col.ref")}</th><th>{t(L, "link.console.detail.col.utm")}</th>
              <th>{t(L, "link.console.detail.col.device")}</th><th>{t(L, "link.console.detail.col.region")}</th><th>{t(L, "link.console.detail.col.contact")}</th>
            </tr></thead><tbody>
              {clicks.map((c) => {
                const u = [c.utm.utm_source, c.utm.utm_medium, c.utm.utm_campaign].filter(Boolean).join(" · ");
                const who = c.contact_id ? byId.get(c.contact_id) : null;
                const av = who ? avatarView(who) : null;
                return (
                  <tr key={c.id}>
                    <td className="lk-num">{clickTime(c.at, L)}</td>
                    <td>{c.referrer_domain ?? t(L, c.qr ? "link.console.detail.qrRef" : "link.console.detail.direct")}</td>
                    <td>{u ? <span className="lk-utm">{u}</span> : <span className="none">-</span>}</td>
                    <td>{[c.os, c.browser ? browserName(c.browser, L) : null].filter(Boolean).join(" · ") || deviceName(c.device, L)}</td>
                    <td>{c.region || (c.country ? countryName(c.country, L) : <span className="none">-</span>)}</td>
                    <td><span className="act2">{c.contact_id ? <>
                      <a className="cust" href={`${baseUrl()}/console/${slug}/contacts/${c.contact_id}`}>{av?.src && <img src={av.src} alt="" style={{ background: av.bg }} />}{who?.name || t(L, "link.console.detail.anon", { id: c.contact_id.slice(0, 4) })}</a>
                      {c.attributed_via && <span className={`lk-chip${c.attributed_via === "form_submit" ? " brand" : ""}`}>{t(L, `link.via.${c.attributed_via}`)}</span>}
                    </> : <span className="none">-</span>}</span></td>
                  </tr>
                );
              })}
            </tbody></table></div>
          ) : <p className="lk-muted">{t(L, "link.console.detail.logEmpty")}</p>}
        </div>
      </div></main>
    </div>
  );
}
