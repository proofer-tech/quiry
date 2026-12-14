import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { servicesOn } from "@/lib/services-on";
import { baseUrl } from "@/lib/base-url";
import { listItems, termSites, type TermItem, type TermSite } from "@/lib/consent-items";
import PartnerBadge from "@/components/PartnerBadge";
import SitePick, { Fav } from "@/components/console/SitePick";
import { termCtx } from "../title";
import TermActions from "../TermActions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  return { title: t((await termCtx((await params).ws)).locale, "term.docTitle") };
}

// 광고 항목은 사이트마다 따로 쌓이고(보내는 사람과 채널 단위), 필수로 바꿀 수 없다
const AD = new Set(["marketing_email", "marketing_sms", "night_ad"]);

const pickOf = (slug: string) => (s: TermSite) => ({ key: s.key, name: s.name, sub: s.domain || null, icon: s.icon, href: `/${slug}?site=${encodeURIComponent(s.key)}` });
function Stack({ sites, label }: { sites: TermSite[]; label: string }) {
  return (
    <span className="td-sites">
      <span className="td-stack">{sites.slice(0, 3).map((s, i) => <span key={s.id} title={s.name} style={{ marginLeft: i ? -6 : 0 }}><Fav src={s.icon} name={s.name} size={22} /></span>)}</span>
      <span>{label}</span>
    </span>
  );
}

// 약관과 동의 항목 목록(시안 TermItems): 항목 표, 자동 통지와 재확인, quiry 표시, 항목 종류
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ site?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/${ws}`)}`);
  const ctx = await termCtx(ws);
  await requirePermission(ctx, "send.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  const pick = pickOf(slug);
  if (!servicesOn(ctx.workspace.settings).term) return (
    <div className="sd-shell"><main className="sd-content"><div className="sd-wrap">
      <header className="sd-head"><div><h1>{t(L, "term.off.title")}</h1><p className="sd-sub">{t(L, "term.off.body")}</p></div></header>
      <a className="sd-btn" style={{ alignSelf: "flex-start" }} href={`${baseUrl()}/console/${slug}/settings/integrations`}>{t(L, "term.off.go")}</a>
    </div></main></div>
  );
  const [sites, items] = await Promise.all([termSites(ctx.workspace.id), listItems(ctx.workspace.id)]);
  const cur = sites.find((s) => s.key === sp.site) ?? null;
  const shown = cur ? [cur] : sites;
  const write = ctx.can("send.write") && !ctx.workspace.locked_at;
  const T = {
    seed: t(L, "term.add.seed"), create: t(L, "term.add.create"), seedTitle: t(L, "term.seed.title"), seedBody: t(L, "term.seed.body"), seedGo: t(L, "term.seed.go"),
    createTitle: t(L, "term.create.title"), createName: t(L, "term.create.name"), createPh: t(L, "term.create.ph"), createGo: t(L, "term.create.go"), cancel: t(L, "term.cancel"),
    "err.forbidden": t(L, "term.err.forbidden"), "err.invalid": t(L, "term.err.invalid"), "err.fail": t(L, "term.err.fail"),
  };
  const row = (it: TermItem) => {
    const ad = it.template_key ? AD.has(it.template_key) : false;
    return (
      <tr key={it.id}>
        <td><b>{it.name}</b>{(it.template_key === "marketing_email" || it.template_key === "marketing_sms") && <><br /><span className="td-tiny td-ad">{t(L, "term.adNote")}</span></>}</td>
        <td><span className={`sd-chip${it.template_key ? " brand" : ""}`}>{t(L, it.template_key ? "term.kind.template" : "term.kind.custom")}</span></td>
        <td>{t(L, ad ? "term.req.optional" : "term.req.maybe")}</td>
        <td>{t(L, "term.use.none")}</td>
        <td><Stack sites={shown} label={cur ? cur.name : t(L, ad ? "term.site.each" : "term.allSites")} /></td>
        <td className="sd-num">{it.version ?? "-"}</td>
        <td className="td-r sd-num">{it.version ? t(L, "term.people", { n: it.granted.toLocaleString(L === "en" ? "en-US" : "ko-KR") }) : "-"}</td>
        <td className="td-r"><a className="sd-btn ghost xs" href={`/${slug}/i/${it.id}`}>{t(L, it.version ? "term.act.view" : "term.act.on")}</a></td>
      </tr>
    );
  };
  const sw = (label: string, on = false) => (
    <label className="td-sw"><input type="checkbox" disabled defaultChecked={on} /><span className="td-swt" /><span className="sd-sr">{label}</span></label>
  );
  return (
    <div className="sd-shell">
      <main className="sd-content"><div className="sd-wrap td-wrap">
        <header className="sd-head">
          <div><span className="td-eyebrow">{t(L, "term.eyebrow")}</span><h1>{t(L, "term.title")}</h1><p className="sd-sub td-lead">{t(L, "term.lead")}</p></div>
          <span className="td-acts">
            <SitePick locale={L} current={cur ? pick(cur) : "all"} items={sites.map(pick)} all={{ href: `/${slug}` }} footHref={`/console/${slug}/settings/sites/new`} />
            <TermActions ws={slug} can={write} T={T} />
          </span>
        </header>
        <div className="td-banner warn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></svg><div><b>{t(L, "term.draft.title")}</b>{t(L, "term.draft.body")}</div></div>
        <section className="td-sec first">
          <div className="td-tw"><table className="td-tb">
            <thead><tr>{["item", "kind", "required", "use", "site", "version"].map((k) => <th key={k}>{t(L, `term.col.${k}`)}</th>)}<th className="td-r">{t(L, "term.col.granted")}</th><th><span className="sd-sr">{t(L, "term.col.act")}</span></th></tr></thead>
            <tbody>{items.map(row)}</tbody>
          </table>{!items.length && <div className="sd-empty">{t(L, "term.empty")}</div>}</div>
        </section>
        <section className="td-sec" id="auto">
          <div className="td-sech"><h2>{t(L, "term.auto.title")} <PartnerBadge /></h2><a className="sd-btn xs" href={`${baseUrl()}/console/${slug}/settings`}>{t(L, "term.auto.switch")}</a></div>
          <p className="sd-muted">{t(L, "term.auto.sub")}</p>
          <div className="td-swrow"><div className="td-swt2"><b>{t(L, "term.auto.result")}</b><span>{t(L, "term.auto.resultSub")}</span></div>{sw(t(L, "term.auto.resultSw"))}</div>
          <div className="td-swrow"><div className="td-swt2"><b>{t(L, "term.auto.re")}</b><span>{t(L, "term.auto.reSub")}</span></div>{sw(t(L, "term.auto.reSw"))}</div>
          <div className="td-banner info"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg><div><b>{t(L, "term.free.title")}</b>{t(L, "term.free.body")}</div></div>
        </section>
        <section className="td-sec" id="brand">
          <div className="td-sech"><h2>{t(L, "term.brand.title")} <PartnerBadge /></h2></div>
          <div className="td-swrow"><div className="td-swt2"><b>{t(L, "term.brand.sw")}</b><span>{t(L, "term.brand.sub")}</span></div>{sw(t(L, "term.brand.swLabel"), true)}</div>
        </section>
        <section className="td-sec">
          <h2>{t(L, "term.kinds.title")}</h2>
          <div className="td-two">
            <div className="td-card"><div className="td-ch"><h3>{t(L, "term.kinds.tpl")}</h3><span className="sd-chip brand">{t(L, "term.kinds.tplChip")}</span></div><div className="td-cb"><p className="sd-muted">{t(L, "term.kinds.tplA")}</p><p className="sd-muted">{t(L, "term.kinds.tplB")}</p></div></div>
            <div className="td-card"><div className="td-ch"><h3>{t(L, "term.kinds.own")}</h3><span className="sd-chip">{t(L, "term.kinds.ownChip")}</span></div><div className="td-cb"><p className="sd-muted">{t(L, "term.kinds.ownA")}</p><p className="sd-muted">{t(L, "term.kinds.ownB")}</p></div></div>
          </div>
        </section>
      </div></main>
    </div>
  );
}
