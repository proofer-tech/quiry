import type { Metadata } from "next";
import { brandedMeta } from "@/lib/host-brand";
import { t } from "@/lib/i18n";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { widgetLocale, widgetSetting } from "@/lib/locale";
import { loadWidget, siteOf, widgetTheme } from "@/lib/widget";
import { CUSTOMER_POLICY_PATH } from "@/lib/legal";
import { privacyOn } from "@/lib/legal-data-public";
import { themeCss } from "@/lib/theme";
import { siteByPageSlug } from "@/lib/page-slug";
import WidgetApp from "../../w/[ws]/[widget]/WidgetApp";
import type { BusinessHours } from "../../w/[ws]/[widget]/page";
import AppNav from "../AppNav";
import { appCtx } from "../data";
import { buildInbox } from "@/lib/customer-core";
import { loadAccount } from "@/lib/customer-inbox";
import InstallSheet, { HandoffExchange } from "./InstallSheet";
import "@/styles/q-base.css";
import "../../w/[ws]/[widget]/widget.css";

// 탭 제목 "{사이트 이름} 문의". 사이트가 없으면 제목을 정하지 않는다(본체가 notFound 를 낸다)
export async function siteMetadata(site: string): Promise<Metadata> {
  const found = await siteByPageSlug(site.toLowerCase());
  if (!found || "redirect" in found) return {};
  const ctx = await loadWidget(found.ws, found.widget).catch(() => null);
  if (!ctx) return {};
  const h = await headers();
  const locale = widgetLocale(siteOf(ctx), h.get("accept-language"));
  return brandedMeta(t(locale, "app.siteTitle", { name: ctx.widget.display_name || ctx.widget.name }), h.get("host"), locale);
}

// /c/:site 와 /c/:site/:conversation 의 공통 본체. 로그인 없이 열리고, 위젯과 같은 방문자 흐름(익명 세션)이다.
// 예전 주소(별칭)면 새 주소로 넘긴다.
export default async function SiteScreen({ site, conversation, linkKey }: { site: string; conversation?: string; linkKey?: string }) {
  const found = await siteByPageSlug(site.toLowerCase());
  if (!found) notFound();
  if ("redirect" in found) redirect(`/c/${found.redirect}${conversation ? `/${conversation}` : ""}`);
  const ctx = await loadWidget(found.ws, found.widget).catch(() => null);
  if (!ctx) notFound();
  const theme = widgetTheme(ctx);
  const settings = siteOf(ctx);
  const locale = widgetLocale(settings, (await headers()).get("accept-language"));
  const legal = (await privacyOn()) ? { name: ctx.workspace.name, url: ctx.widget.privacy_url ?? CUSTOMER_POLICY_PATH } : null;
  const { s, L } = await appCtx();
  const unread = s ? await loadAccount(s).then(({ convs, sites }) => buildInbox(convs, sites, { view: "unread" }).length > 0).catch(() => false) : false;
  return (
    <>
      <style id="qw-theme" dangerouslySetInnerHTML={{ __html: themeCss(theme) }} />
      <WidgetApp
        ws={found.ws} widget={found.widget}
        supabaseUrl={process.env.SUPABASE_URL!} publishableKey={process.env.SUPABASE_PUBLISHABLE_KEY!}
        theme={theme} legal={legal} faq={ctx.widget.faq ?? []}
        intro={ctx.widget.intro_title || ctx.widget.intro_body ? { title: ctx.widget.intro_title ?? "", body: ctx.widget.intro_body ?? "" } : null}
        locale={locale} auto={widgetSetting(settings) === "auto"}
        businessHours={(settings as { businessHours?: BusinessHours }).businessHours ?? null}
        nav={<AppNav L={L} cur="services" unread={unread} />}
        app={{ slug: found.slug, conv: conversation && /^[0-9a-f-]{36}$/.test(conversation) ? conversation : undefined, key: typeof linkKey === "string" ? linkKey : undefined }}
      />
      <HandoffExchange />
      <InstallSheet locale={locale} />
    </>
  );
}
