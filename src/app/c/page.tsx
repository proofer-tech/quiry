import type { Metadata } from "next";
import Link from "next/link";
import "./c.css";
import { appCtx, initialOf, toneOf } from "./data";
import AppNav from "./AppNav";
import NewFab from "./NewFab";
import SignedOut from "./SignedOut";
import ServiceFilter from "./ServiceFilter";
import { buildDrawer, buildInbox } from "@/lib/customer-core";
import { loadAccount } from "@/lib/customer-inbox";
import { INTL_LOCALE, t } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: t((await appCtx()).L, "app.home.title") };
}

export const dynamic = "force-dynamic";

// 고객 앱 문의함(MobileHome): 최근순 한 목록, 서비스 셀렉트, 하단 탭. ?site= 로 서비스를, ?view=unread 로 새 답변만 건다
// 로그아웃 상태는 SignedOut(MobileSignedOut, MobileSignInVerify)
export default async function CHome({ searchParams }: { searchParams: Promise<{ site?: string; view?: string }> }) {
  const { s, L } = await appCtx();
  if (!s) return <SignedOut L={L} />;
  const sp = await searchParams;
  const view = sp.view === "unread" ? "unread" : "";
  const { convs, sites } = await loadAccount(s);
  const all = buildInbox(convs, sites, {});
  const list = buildInbox(convs, sites, { site: sp.site, view });
  const drawer = buildDrawer(convs, sites);
  const unread = all.reduce((n, c) => n + (c.contact_unread_count > 0 ? 1 : 0), 0);
  const per = (id: string) => all.filter((c) => c.widget_id === id).length;
  const fmt = (iso: string) => {
    const d = new Date(iso), now = new Date(), day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(x);
    if (day(d) === day(now)) return new Intl.DateTimeFormat(INTL_LOCALE[L], { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" }).format(d);
    if (day(d) === day(new Date(now.getTime() - 86400_000))) return t(L, "app.home.yesterday");
    return new Intl.DateTimeFormat(INTL_LOCALE[L], { timeZone: "Asia/Seoul", month: "long", day: "numeric" }).format(d);
  };
  const row = (c: (typeof list)[number]) => {
    const fresh = c.contact_unread_count > 0;
    return (
      <Link key={c.id} className="qw-row" href={`/c/${c.site_slug}/${c.id}`}>
        <span className={`qw-clogo${c.favicon_url ? " has-img" : ""}`} aria-hidden="true" style={c.favicon_url ? undefined : { background: toneOf(c.widget_id) }}>{c.favicon_url ? <img src={c.favicon_url} alt="" /> : initialOf(c.site_name)}</span>
        <span className="body">
          <span className="svc"><b>{c.site_name}</b><span className="when">{fmt(c.last_message_at)}</span></span>
          <span className="pv">{c.last_message_preview}</span>
          {fresh ? <span className="state new"><span className="qw-dot new" />{t(L, "app.home.newReply")}</span>
            : <span className="state">{c.last_message_sender === "operator" ? t(L, "widget.list.replied") : t(L, "widget.list.awaitingReply")}</span>}
        </span>
      </Link>
    );
  };
  const group = (title: string, rows: typeof list) => rows.length ? (
    <section className="qw-card"><h2>{title}</h2>{rows.map((c, i) => <div key={c.id}>{i > 0 && <div className="qw-sep" />}{row(c)}</div>)}</section>
  ) : null;
  const active = list.filter((c) => c.status !== "closed"), closed = list.filter((c) => c.status === "closed");
  return (
    <div className="qw">
      <div className="qw-head">
        <h1 className="qw-title">{t(L, "app.home.title")}</h1>
        <span className="sub">{t(L, "app.home.summary", { sites: drawer.length, unread })}</span>
      </div>
      <main className="qw-main">
        <div className="qw-filter">
          <ServiceFilter label={t(L, "app.home.serviceFilter")} value={sp.site ?? ""} view={view}
            options={[{ id: "", label: t(L, "app.home.allServices") }, ...drawer.map((d) => ({ id: d.site_id, label: `${d.name} (${per(d.site_id)})` }))]} />
        </div>
        {list.length ? <>{group(t(L, "app.home.active"), active)}{group(t(L, "app.home.closed"), closed)}</>
          : <p className="qw-empty">{t(L, view ? "app.home.emptyUnread" : "app.home.empty")}</p>}
      </main>
      <AppNav L={L} cur="inbox" unread={unread > 0} />
      <NewFab s={s} L={L} />
    </div>
  );
}
