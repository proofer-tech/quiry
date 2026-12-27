import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { servicesOn } from "@/lib/services-on";
import { baseUrl, planUrl } from "@/lib/base-url";
import { listItems, termSites, type TermItem, type TermSite } from "@/lib/consent-items";
import PartnerBadge from "@/components/PartnerBadge";
import SitePick from "@/components/console/SitePick";
import { termCtx } from "../title";
import TermActions from "../TermActions";
import TermCopy from "../TermCopy";
import { TermImport, TermImportCard, TermImportMore } from "../TermImport";
import TermSwitch from "../TermSwitch";
import { importDialogText, undoableImport } from "@/lib/import-props";
import { readTerm } from "@/lib/term-settings";
import { hasFeature } from "@/lib/plan-table";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  return { title: t((await termCtx((await params).ws)).locale, "term.docTitle") };
}

// 광고 항목은 사이트마다 따로 쌓이고(보내는 사람과 채널 단위), 필수로 바꿀 수 없다
const AD = new Set(["marketing_email", "marketing_sms", "night_ad"]);

const pickOf = (slug: string) => (s: TermSite) => ({ key: s.key, name: s.name, sub: s.domain || null, icon: s.icon, href: `/console/${slug}?site=${encodeURIComponent(s.key)}` });

// 약관과 동의 항목 목록(시안 TermItems): 항목 표, 자동 통지와 재확인, quiry 표시
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ site?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}`)}`);
  const ctx = await termCtx(ws);
  await requirePermission(ctx, "term.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  const pick = pickOf(slug);
  if (!servicesOn(ctx.workspace.settings).term) return (
    <div className="sd-shell"><main className="sd-content"><div className="sd-wrap">
      <header className="sd-head"><div><h1>{t(L, "term.off.title")}</h1><p className="sd-sub">{t(L, "term.off.body")}</p></div></header>
      <a className="sd-btn" style={{ alignSelf: "flex-start" }} href={`${baseUrl()}/console/${slug}/settings/integrations`}>{t(L, "term.off.go")}</a>
    </div></main></div>
  );
  const sites = await termSites(ctx.workspace.id);
  // 항목은 모두 사이트 하나에 속하므로 사이트를 반드시 하나 고른 채로 보인다(키가 없거나 틀리면 첫 사이트)
  const cur = sites.find((s) => s.key === sp.site) ?? sites[0] ?? null;
  if (!cur) return (
    <div className="sd-shell"><main className="sd-content"><div className="sd-wrap">
      <header className="sd-head"><div><h1>{t(L, "term.title")}</h1><p className="sd-sub">{t(L, "term.noSites")}</p></div></header>
      <a className="sd-btn" style={{ alignSelf: "flex-start" }} href={`${baseUrl()}/console/${slug}/settings/sites/new`}>{t(L, "term.noSites.go")}</a>
    </div></main></div>
  );
  const items = await listItems(ctx.workspace.id, cur.id);
  // 새 사이트: 기본 템플릿 초안만 있고 배포한 항목이 하나도 없을 때
  const fresh = items.length > 0 && items.every((i) => i.template_key && !i.version);
  const cp = { id: cur.id, name: cur.name, domain: cur.domain };
  const write = ctx.can("term.write") && !ctx.workspace.locked_at;
  const imp = write && ctx.can("contact.edit") ? {
    ws: slug, site: cur.id, empty: items.every((i) => !i.granted), undo: await undoableImport(ctx), labels: importDialogText(L, "term"),
    text: { more: t(L, "import.place.more"), undo: t(L, "import.place.undo"), title: t(L, "import.place.term.title"), sub: t(L, "import.place.term.sub"), saved: t(L, "import.place.term.saved") },
  } : null;
  const kc = ["title", "close", "to", "from", "items", "pick", "none", "new", "draft", "over", "unpub", "unpubV", "note", "go", "done"];
  const C = { ...Object.fromEntries(kc.map((k) => [k, t(L, `term.copy.${k}`)])), btn: t(L, "term.add.copy"), cancel: t(L, "term.cancel"), kindT: t(L, "term.kind.template"), kindC: t(L, "term.kind.custom"), "err.forbidden": t(L, "term.err.forbidden"), "err.invalid": t(L, "term.err.invalid"), "err.fail": t(L, "term.err.fail") } as React.ComponentProps<typeof TermCopy>["T"];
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
        <td className="sd-num">{it.version ?? <span className="sd-chip memo">{t(L, "term.chip.draft")}</span>}</td>
        <td className="td-r sd-num">{it.version || it.granted ? t(L, "term.people", { n: it.granted.toLocaleString(L === "en" ? "en-US" : "ko-KR") }) : "-"}</td>
        <td className="td-r"><a className="sd-btn ghost xs" href={`/console/${slug}/i/${it.id}`}>{t(L, it.version ? "term.act.view" : "term.act.edit")}</a></td>
      </tr>
    );
  };
  const partner = hasFeature(ctx.workspace, "consent_notice_mail"), term = readTerm(ctx.workspace.settings, ctx.workspace);
  const sw = (label: string, field: "autoNotice" | "reconfirm" | "showQuiry") => partner ? (
    <TermSwitch ws={slug} field={field} on={field === "showQuiry" ? term.showQuiry : term[field].on} label={label} needs={t(L, "term.auto.needs")} err={t(L, "term.err.fail")} />
  ) : (
    <label className="td-sw"><input type="checkbox" disabled defaultChecked={field === "showQuiry"} /><span className="td-swt" /><span className="sd-sr">{label}</span></label>
  );
  return (
    <div className="sd-shell">
      <TermImport key={cur.id} data={imp}><main className="sd-content"><div className="sd-wrap td-wrap">
        <header className="sd-head">
          <div><span className="td-eyebrow">{t(L, "term.eyebrow")}</span><h1>{t(L, "term.title")}</h1><p className="sd-sub td-lead">{t(L, "term.lead")}</p></div>
          <span className="td-acts">
            <SitePick locale={L} current={pick(cur)} items={sites.map(pick)} footHref={`/console/${slug}/settings/sites/new`} />
            <TermCopy ws={slug} to={cp} sites={sites} can={write} T={C} />
            <TermActions ws={slug} site={cur.id} can={write} T={T} />
            <TermImportMore />
          </span>
        </header>
        <div className="td-banner warn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></svg><div><b>{t(L, "term.draft.title")}</b>{t(L, "term.draft.body")}</div></div>
        {fresh && <div className="td-banner info" style={{ marginTop: 12 }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg><div><b>{t(L, "term.new.title")}</b>{t(L, "term.new.body")}</div><span className="td-ba"><TermCopy ws={slug} to={cp} sites={sites} can={write} T={C} variant="banner" /></span></div>}
        <section className="td-sec first">
          <div className="td-tw"><table className="td-tb">
            <thead><tr>{["item", "kind", "required", "use", "version"].map((k) => <th key={k}>{t(L, `term.col.${k}`)}</th>)}<th className="td-r">{t(L, "term.col.granted")}</th><th><span className="sd-sr">{t(L, "term.col.act")}</span></th></tr></thead>
            <tbody>{items.map(row)}</tbody>
          </table>{!items.length && <div className="sd-empty">{t(L, "term.empty")}</div>}</div>
          {imp?.empty && <div className="td-imp"><TermImportCard /></div>}
          <p className="sd-muted">{t(L, fresh ? "term.footNew" : "term.foot", { site: cur.name, host: cur.domain ?? "-", n: items.length })}</p>
        </section>
        <section className="td-sec" id="auto">
          <div className="td-sech"><h2>{t(L, "term.auto.title")} {!partner && <PartnerBadge href={planUrl(slug, "term")} title={t(L, "term.partner.title")} />}</h2></div>
          <p className="sd-muted">{t(L, "term.auto.sub")}</p>
          <div className="td-swrow"><div className="td-swt2"><b>{t(L, "term.auto.result")}</b><span>{t(L, "term.auto.resultSub")}</span></div>{sw(t(L, "term.auto.resultSw"), "autoNotice")}</div>
          <div className="td-swrow"><div className="td-swt2"><b>{t(L, "term.auto.re")}</b><span>{t(L, "term.auto.reSub")}</span></div>{sw(t(L, "term.auto.reSw"), "reconfirm")}</div>
          {!partner && <div className="td-banner info"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg><div><b>{t(L, "term.free.title")}</b>{t(L, "term.free.body")}</div></div>}
        </section>
        <section className="td-sec" id="brand">
          <div className="td-sech"><h2>{t(L, "term.brand.title")} {!partner && <PartnerBadge href={planUrl(slug, "term")} title={t(L, "term.partner.title")} />}</h2></div>
          <div className="td-swrow"><div className="td-swt2"><b>{t(L, "term.brand.sw")}</b><span>{t(L, partner ? "term.brand.subPartner" : "term.brand.sub")}</span></div>{sw(t(L, "term.brand.swLabel"), "showQuiry")}</div>
        </section>
      </div></main></TermImport>
    </div>
  );
}
