import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { servicesOn } from "@/lib/services-on";
import { listTemplates, type TemplateRow } from "@/lib/send-templates";
import Icon from "@/components/console/Icon";
import { deleteTemplateAction, useTemplateAction } from "../../actions";
import { sendCtx } from "../../title";
import { SendOff } from "../../SendOff";
import { monthDay } from "../../fmt";
import { db, must } from "@/lib/db";
import { visibleSites } from "@/lib/settings/sites";
import SitePick from "@/components/console/SitePick";
import { createSendAction } from "../../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  return { title: t((await sendCtx((await params).ws)).locale, "send.tpl.docTitle") };
}

// 제목과 본문에 쓴 {치환자}를 순서대로, 기본값은 떼고 한 번씩
const varsOf = (tp: TemplateRow) => {
  const text = [tp.subject, tp.body, JSON.stringify(tp.blocks)].join("\n");
  return [...new Set([...text.matchAll(/\{([^{}|"\\\n]{1,40})(?:\|[^{}"\\\n]*)?\}/g)].map((m) => m[1].trim()))];
};
const Vars = ({ tp, L }: { tp: TemplateRow; L: "ko" | "en" }) => {
  const v = varsOf(tp);
  return <span className="sd-vars">{v.length ? v.map((x) => <span key={x} className="sd-var">{`{${x}}`}</span>) : <span className="sd-muted">{t(L, "send.tpl.noVars")}</span>}</span>;
};
// 시스템 템플릿 미리 보기: 제목과 본문 글만 보여 준다
const plain = (tp: TemplateRow) => tp.blocks.flatMap((b) => ("runs" in b ? [b.runs.map((r) => r.text).join("")] : "items" in b ? b.items.map((it) => it.map((r) => r.text).join("")) : [])).filter(Boolean).join("\n");

// 템플릿 목록(시안 SendTemplates): 메일과 문자 탭, 내 템플릿, quiry 시스템 템플릿(잠김)
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ tab?: string; site?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/${ws}/templates`)}`);
  const ctx = await sendCtx(ws);
  await requirePermission(ctx, "send.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  if (!servicesOn(ctx.workspace.settings).send) return <SendOff L={L} slug={slug} />;
  const tab = sp.tab === "sms" ? "sms" : "mail";
  const all = await listTemplates(ctx.workspace.id);
  const sites = await visibleSites(ctx);
  const cur = sites.find((x) => x.key === sp.site);
  // 사이트를 고르면 그 사이트용과 모든 사이트용 템플릿이 보인다
  const mine = all.filter((x) => !x.system && x.channel === tab && (!cur || !x.site_key || x.site_key === cur.key));
  const ids = [...new Set(mine.map((x) => x.updated_by ?? x.created_by).filter((x): x is string => !!x))];
  const who = new Map((ids.length ? must(await db().from("accounts").select("id,name,email").in("id", ids)) as { id: string; name: string | null; email: string }[] : []).map((a) => [a.id, a.name || a.email.split("@")[0]]));
  const q = (extra: string) => { const p = [tab === "sms" ? "tab=sms" : "", extra].filter(Boolean).join("&"); return `/${slug}/templates${p ? `?${p}` : ""}`; };
  const siteName = (k: string | null) => (k ? sites.find((x) => x.key === k)?.name ?? k : t(L, "send.tpl.allSites"));
  const sys = all.filter((x) => x.system && x.channel === tab);
  const count = (c: "mail" | "sms") => all.filter((x) => !x.system && x.channel === c).length;
  const write = ctx.can("send.write") && !ctx.workspace.locked_at;
  return (
    <div className="sd-shell">
      <header className="sd-top"><span className="sd-prod"><Icon name="send" /><span>{t(L, "send.console.product")}</span></span><span className="sd-vsep" /><span className="sd-muted">{ctx.workspace.name}</span>
        <nav className="sd-ttabs" aria-label={t(L, "send.tpl.nav")}><Link href={`/${slug}`}>{t(L, "send.tpl.navList")}</Link><Link href={`/${slug}/templates`} aria-current="page">{t(L, "send.tpl.navTpl")}</Link></nav>
        <span style={{ flex: 1 }} />
        {write && (tab === "sms" ? <Link href={`/${slug}/sms`} className="sd-btn xs">{t(L, "send.tpl.new")}</Link>
          : <form action={createSendAction.bind(null, slug)}><button type="submit" className="sd-btn xs">{t(L, "send.tpl.new")}</button></form>)}
      </header>
      <main className="sd-content"><div className="sd-wrap">
        <header className="sd-head"><div><h1>{t(L, "send.tpl.title")}</h1><p className="sd-sub">{t(L, "send.tpl.sub")}</p></div>
          <SitePick locale={L} current={cur ? { key: cur.key, name: cur.name, sub: cur.domain, icon: cur.icon, href: q(`site=${encodeURIComponent(cur.key)}`) } : "all"}
            items={sites.map((x) => ({ key: x.key, name: x.name, sub: x.domain, icon: x.icon, href: q(`site=${encodeURIComponent(x.key)}`) }))} all={{ href: q("") }} footHref={`/console/${slug}/settings/sites/new`} /></header>
        <nav className="sd-tabs" aria-label={t(L, "send.tpl.title")}>
          <Link href={`/${slug}/templates`} aria-current={tab === "mail" ? "page" : undefined}>{t(L, "send.tpl.tabMail")} <small>{count("mail")}</small></Link>
          <Link href={`/${slug}/templates?tab=sms`} aria-current={tab === "sms" ? "page" : undefined}>{t(L, "send.tpl.tabSms")} <small>{count("sms")}</small></Link>
        </nav>
        <div className={`sd-list sd-tpl mine ${tab}`} role="table" aria-label={t(L, "send.tpl.title")}>
          <div className="sd-row hd" role="row"><span role="columnheader">{t(L, "send.tpl.col.name")}</span>{tab === "mail" && <span role="columnheader">{t(L, "send.tpl.col.kind")}</span>}<span role="columnheader">{t(L, "send.tpl.col.vars")}</span><span role="columnheader">{t(L, "send.tpl.col.site")}</span><span role="columnheader">{t(L, "send.tpl.col.used")}</span><span role="columnheader">{t(L, "send.tpl.col.updated")}</span><span role="columnheader"><span className="sd-sr">{t(L, "send.tpl.col.act")}</span></span></div>
          {mine.map((tp) => (
            <div key={tp.id} className="sd-row" role="row">
              <span className="sd-name" role="cell">{tp.name}</span>
              {tab === "mail" && <span role="cell"><span className={`sd-chip${tp.purpose === "ad" ? " brand" : ""}`}>{t(L, tp.purpose === "ad" ? "send.tpl.kindAd" : "send.tpl.kindGeneral")}</span></span>}
              <span role="cell"><Vars tp={tp} L={L} /></span>
              <span role="cell">{siteName(tp.site_key)}</span>
              <span role="cell">{t(L, "send.tpl.usedN", { n: tp.used_count })}</span>
              <span className="sd-muted" role="cell">{[who.get(tp.updated_by ?? tp.created_by ?? ""), monthDay(tp.updated_at, L)].filter(Boolean).join(" · ")}</span>
              <span className="sd-acts" role="cell">
                {write && tp.channel === "mail" && <>
                  <form action={useTemplateAction.bind(null, slug, tp.id, false)}><button type="submit" className="sd-btn outline xs">{t(L, "send.tpl.use")}</button></form>
                  <form action={useTemplateAction.bind(null, slug, tp.id, true)}><button type="submit" className="sd-btn ghost xs">{t(L, "send.tpl.edit")}</button></form>
                </>}
                {write && tp.channel === "sms" && <Link href={`/${slug}/sms?tpl=${tp.id}`} className="sd-btn outline xs">{t(L, "send.tpl.use")}</Link>}
                {write && <form action={deleteTemplateAction.bind(null, slug, tp.id)}><button type="submit" className="sd-btn ghost xs" aria-label={`${t(L, "send.tpl.delete")}: ${tp.name}`}>{t(L, "send.tpl.delete")}</button></form>}
              </span>
            </div>
          ))}
          {!mine.length && <div className="sd-empty">{t(L, "send.tpl.empty")}</div>}
        </div>
        <p className="sd-muted">{t(L, "send.tpl.keep")}</p>
        {!!sys.length && <>
          <div className="sd-sech"><h2>{t(L, "send.tpl.sysTitle")}</h2><span className="sd-hint">{t(L, "send.tpl.sysSub")}</span></div>
          <div className="sd-list sd-tpl sys" role="table" aria-label={t(L, "send.tpl.sysTitle")}>
            <div className="sd-row hd" role="row"><span role="columnheader">{t(L, "send.tpl.col.name")}</span><span role="columnheader">{t(L, "send.tpl.col.vars")}</span><span role="columnheader">{t(L, "send.tpl.col.app")}</span><span role="columnheader"><span className="sd-sr">{t(L, "send.tpl.col.act")}</span></span></div>
            {sys.map((tp) => (
              <div key={tp.id} className="sd-row" role="row">
                <span className="sd-name" role="cell">{tp.name} <span className="sd-chip" title={t(L, "send.tpl.sysLocked")}><Icon name="lock" />{t(L, "send.tpl.sysChip")}</span></span>
                <span role="cell"><Vars tp={tp} L={L} /></span>
                <span className="sd-muted" role="cell">{t(L, `send.tpl.app.${tp.system_key}`)}</span>
                <span className="sd-acts" role="cell">
                  <details className="sd-prevbox"><summary className="sd-btn ghost xs">{t(L, "send.tpl.preview")}</summary><div className="sd-prevtxt"><b>{tp.subject}</b><p>{tp.channel === "sms" ? tp.body : plain(tp)}</p></div></details>
                </span>
              </div>
            ))}
          </div>
          <p className="sd-hint">{t(L, "send.tpl.sysFoot")}</p>
        </>}
      </div></main>
    </div>
  );
}
