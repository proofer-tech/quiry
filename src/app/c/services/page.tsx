import type { Metadata } from "next";
import "../c.css";
import { redirect } from "next/navigation";
import { appCtx, initialOf, toneOf } from "../data";
import AppNav from "../AppNav";
import NewFab from "../NewFab";
import ServicesView, { type Svc } from "../ServicesView";
import { buildDrawer, buildInbox } from "@/lib/customer-core";
import { loadAccount } from "@/lib/customer-inbox";
import { t } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: t((await appCtx()).L, "app.services.title") };
}

export const dynamic = "force-dynamic";

// 서비스 서랍(MobileServices): 문의한 서비스를 4열 아이콘으로. 진행 중 문의가 있으면 진행 중, 없으면 종료 묶음
export default async function CServices() {
  const { s, L } = await appCtx();
  if (!s) redirect("/c");
  const { convs, sites } = await loadAccount(s);
  const drawer = buildDrawer(convs, sites);
  const unreadAny = buildInbox(convs, sites, { view: "unread" }).length > 0;
  const svc = (d: (typeof drawer)[number]): Svc => ({
    id: d.site_id, href: `/c/${d.slug}`, name: d.name, initial: initialOf(d.name), tone: toneOf(d.site_id), favicon: d.favicon_url,
    unread: d.unread, open: d.open_now, dim: d.active === 0,
    aria: [d.unread ? t(L, "app.services.aria", { name: d.name, count: d.unread }) : d.name, t(L, d.open_now ? "app.services.ariaOpenNow" : "app.services.ariaClosedNow")].join(", "),
  });
  const secs = [
    { id: "open", title: t(L, "app.services.open"), items: drawer.filter((d) => d.active > 0).map(svc) },
    { id: "past", title: t(L, "app.services.past"), items: drawer.filter((d) => d.active === 0).map(svc) },
  ];
  return (
    <div className="qw">
      <div className="qw-head">
        <h1 className="qw-title">{t(L, "app.services.title")}</h1>
        <span className="sub">{t(L, "app.services.count", { count: drawer.length })}</span>
      </div>
      <main className="qw-main">
        {drawer.length ? <ServicesView placeholder={t(L, "app.services.search")} secs={secs} /> : <p className="qw-empty">{t(L, "app.services.empty")}</p>}
      </main>
      <AppNav L={L} cur="services" unread={unreadAny} />
      <NewFab s={s} L={L} />
    </div>
  );
}
