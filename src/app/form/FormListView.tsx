import Link from "next/link";
import { cookies } from "next/headers";
import { formInstall, whenEn } from "@/lib/install-status";
import { t, type Locale } from "@/lib/i18n";
import InstallChip from "./InstallChip";
import ModuleNudge from "./ModuleNudge";
import { notFound, redirect } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { applyQuery, defaultQuestions, formSites, FREE_FORM_LIMIT, loadSiteForms, parseQuery, PER_OPTIONS, whenKo, type FormItem } from "@/lib/forms-data";
import { Popover } from "@/components/console/Popover";
import Icon from "@/components/console/Icon";
import { archiveForm, createForm, unarchiveForm } from "./actions";
import FormTools from "./FormTools";
import ImportButton from "./ImportButton";
import NewButton from "./NewButton";
import PerPage from "./PerPage";
import RowMenu from "./RowMenu";
import SiteIcon from "@/components/console/SiteIcon";
import "@/styles/q-base.css";
import "./form-list.css";

const STATUS: Record<string, { cls: string; icon?: string }> = {
  open: { cls: "ok dot" }, closed: { cls: "", icon: "lockForm" }, locked: { cls: "memo", icon: "lockForm" }, archived: { cls: "", icon: "archive" },
};
const Chip = ({ s, L }: { s: string; L: Locale }) => { const c = STATUS[s]; return <span className={`qf-chip ${c.cls}`}>{c.icon && <Icon name={c.icon} />}{t(L, `form.fl.status.${s}`)}</span>; };

// 설문 목록(시안 FormList, FormListMany)과 보관함(FormListArchive). 두 화면은 같은 줄 모양을 쓴다.
export default async function FormListView({ params, searchParams, kind }: { params: Promise<{ ws: string; site: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>; kind: "list" | "archive" }) {
  const { ws, site: siteKey } = await params;
  const sp = await searchParams;
  const here = `/${ws}/${siteKey}${kind === "archive" ? "/archive" : ""}`;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(here)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const sites = await formSites(ctx);
  const site = sites.find((s) => s.key === siteKey);
  if (!site) { if (sites[0]) redirect(`/${ctx.workspace.slug}/${sites[0].key}`); notFound(); }
  const manage = await canSite(ctx, "form.manage", site.id);
  const base = `/${ctx.workspace.slug}`;
  const L = ctx.locale, T = (k: string, v?: Record<string, string | number>) => t(L, `form.fl.${k}`, v);

  const all = await loadSiteForms(ctx, site);
  const free = ctx.workspace.plan !== "partner";
  const inList = all.filter((f) => f.status !== "archived"), archived = all.filter((f) => f.status === "archived");
  const blocked = free && all.length >= FREE_FORM_LIMIT; // 보관한 설문도 센다
  const q = parseQuery(sp, kind);
  const page = applyQuery(kind === "list" ? inList : archived, q);
  const link = (over: Record<string, string | number>) => {
    const n = new URLSearchParams(); const cur = { q: q.q, status: q.status, sort: q.sort, per: q.per, ...over };
    for (const [k, v] of Object.entries(cur)) if (v !== "" && v !== undefined) n.set(k, String(v));
    return `${here}?${n}`;
  };
  const showBase = kind === "list" && !q.q && !q.status && page.page === 1; // 기본 설문은 맨 위에 고정한다(검색, 필터 중에는 숨긴다)
  const dq = defaultQuestions(site);
  const err = sp.error;
  // 설문 모듈을 아직 못 봤고 닫지 않은 사이트에만 넛지를 보인다
  const inst = await formInstall(ctx, site.id);
  const nudge = kind === "list" && !inst.form && !(await cookies()).get(`qf-nudge-${site.key}`);

  return (
    <div className="qf-shell">
      <header className="qf-top">
        <Popover className="qf-sitepick-wrap" summary={<summary className="qf-sitepick" aria-label={T("sitePick", { name: site.name })} aria-haspopup="menu">
          <SiteIcon src={site.icon} name={site.name} /><span>{site.name}</span>{site.domain && <small>{site.domain}</small>}<Icon name="down" /></summary>}>
          <div className="qf-menu qf-sites" role="menu">{sites.map((s) => <Link key={s.id} className="qf-menu-item" role="menuitem" aria-current={s.key === site.key ? "page" : undefined} href={`${base}/${s.key}`}><SiteIcon src={s.icon} name={s.name} /><span>{s.name}</span>{s.domain && <small>{s.domain}</small>}</Link>)}</div>
        </Popover>
        <InstallChip href={`${base}/${site.key}/install`} ok={!!inst.core && !!inst.form} locale={ctx.locale} />
      </header>
      <main className="qf-content"><div className="qf-wrap">
        <header className="qf-head">
          {kind === "list" ? (
            <div><h1>{T("title")}</h1><p className="qf-sub">{T("sub", { name: site.name })}</p></div>
          ) : (
            <div><Link className="qf-back" href={`${base}/${site.key}`}><Icon name="left" />{T("title")}</Link><h1>{T("archive")}</h1><p className="qf-sub">{T("archiveSub")}</p></div>
          )}
          {kind === "list" && manage && <div className="qf-actions"><ImportButton ws={ctx.workspace.slug} siteId={site.id} sites={sites.map((s) => ({ id: s.id, name: s.name, domain: s.domain ?? "" }))} blocked={blocked} tip={T("freeTip")} locale={L} /><NewButton action={createForm.bind(null, ctx.workspace.slug, site.key)} blocked={blocked} tip={T("freeTip")} locale={L} /></div>}
        </header>
        {nudge && <ModuleNudge siteKey={site.key} href={`${base}/${site.key}/install`} title={t(ctx.locale, "form.list.nudge", { site: site.domain || site.name })} body={t(ctx.locale, "form.list.nudgeBody")} go={t(ctx.locale, "form.list.nudgeGo")} close={t(ctx.locale, "form.list.nudgeClose")} />}
        {err === "limit" && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{T("errLimit")}</span></div>}
        {err === "fail" && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{T("errFail")}</span></div>}
        {free && kind === "list" && (
          <div className="qf-note"><Icon name="info" /><span>{T("freeNote")} <a className="qf-link" href="https://quiry.me/#pricing">{T("learnPartner")}</a></span></div>
        )}
        {free && kind === "archive" && archived.length > 0 && (
          <div className="qf-note warn"><Icon name="warning" /><span>{T("freeArchiveNote")} <a className="qf-link" href="https://quiry.me/#pricing">{T("learnPartner")}</a></span></div>
        )}
        <FormTools q={q.q} status={q.status} sort={q.sort} per={q.per} kind={kind} locale={L}
          sorts={(kind === "list" ? ["recent", "created", "name", "count"] : ["archived", "name", "count"]).map((k) => [k, T(`sort.${k}`)] as [string, string])}>
          {kind === "list" && <Link className="qf-btn ghost" href={`${here}/archive`}><Icon name="archive" />{T("archive")}{archived.length > 0 && <span className="qf-num qf-sub"> {archived.length}</span>}</Link>}
        </FormTools>
        <div className="qf-list" role="list">
          {showBase && (
            <Link className="qf-row" role="listitem" href={`${base}/f/default?site=${site.key}`}>
              <span className="qf-ic base" aria-hidden="true"><Icon name="form" /></span>
              <span className="qf-ttl"><b>{T("base.title")}<span className="qf-chip">{T("base.chip")}</span></b><small>{T("base.desc")}</small></span>
              <span className="qf-cnt"><b className="qf-num">{dq.length}</b>{T("questions")}</span>
              <span className="qf-cnt">{T("usedInWidget")}</span><span />
            </Link>
          )}
          {page.rows.map((f) => <Row key={f.id} L={L} f={f} kind={kind} ws={ctx.workspace.slug} siteKey={site.key} manage={manage} free={free} />)}
          {!page.rows.length && !showBase && <p className="qf-empty">{T(q.q || q.status ? "empty.filtered" : kind === "archive" ? "empty.archive" : "empty.list")}</p>}
        </div>
        <nav className="qf-foot" aria-label={T("pagesAria")}>
          <span className="qf-num">{kind === "archive" ? T("count", { n: page.total }) : (() => { const unf = !q.q && !q.status, s0 = (page.page - 1) * q.per + 1 + (unf && page.page > 1 ? 1 : 0); return T("range", { total: page.total + (unf ? 1 : 0), from: s0, to: s0 - 1 + page.rows.length + (showBase ? 1 : 0) }); })()}</span>
          <div className="qf-pg">
            {page.page > 1 ? <Link className="qf-pb" aria-label={T("prev")} href={link({ page: page.page - 1 })}><Icon name="left" /></Link> : <span className="qf-pb" aria-label={T("prev")} aria-disabled="true"><Icon name="left" /></span>}
            {Array.from({ length: page.pages }, (_, i) => i + 1).filter((n) => n === 1 || n === page.pages || Math.abs(n - page.page) <= 1).map((n, i, a) => (
              <span key={n} style={{ display: "contents" }}>{i > 0 && n - a[i - 1] > 1 && <span className="qf-gap">…</span>}
                <Link className="qf-pb qf-num" href={link({ page: n })} aria-current={n === page.page ? "page" : undefined}>{n}</Link></span>
            ))}
            {page.page < page.pages ? <Link className="qf-pb" aria-label={T("next")} href={link({ page: page.page + 1 })}><Icon name="chevronRight" /></Link> : <span className="qf-pb" aria-label={T("next")} aria-disabled="true"><Icon name="chevronRight" /></span>}
          </div>
          <PerPage per={q.per} options={PER_OPTIONS} locale={L} />
        </nav>
      </div></main>
    </div>
  );
}

function Row({ L, f, kind, ws, siteKey, manage, free }: { L: Locale; f: FormItem; kind: "list" | "archive"; ws: string; siteKey: string; manage: boolean; free: boolean }) {
  const locked = f.status === "locked", T = (k: string, v?: Record<string, string | number>) => t(L, `form.fl.row.${k}`, v);
  const edit = `/${ws}/f/${f.id}`, resp = `${edit}/responses`;
  if (kind === "archive") {
    const day = f.archived_at ? (L === "en" ? whenEn(f.archived_at) : whenKo(f.archived_at)).replace(/^(오늘|Today).*/i, T("today")) : null;
    const who = [[day, f.archived_by_name ? T("archivedBy", { name: f.archived_by_name }) : T("archivedTo")].filter(Boolean).join(" "), free ? T("counts") : null].filter(Boolean).join(" · ");
    return (
      <div className="qf-row ar" role="listitem">
        <span className="qf-ic" aria-hidden="true"><Icon name="form" /></span>
        <span className="qf-ttl"><b>{f.title}<Chip s="archived" L={L} /></b><small>{who}</small></span>
        <span className="qf-cnt"><b className="qf-num">{f.n}</b>{T("responses")}</span>
        <span className="qf-acts"><Link className="qf-btn outline xs" href={resp}>{T("view")}</Link>
          {manage && <form action={unarchiveForm.bind(null, ws, siteKey, f.id)}><button className="qf-btn outline xs">{T("restore")}</button></form>}</span>
        <span />
      </div>
    );
  }
  return (
    <div className={`qf-row${locked ? " lk" : ""}`} role="listitem">
      <span className="qf-ic" aria-hidden="true"><Icon name="form" /></span>
      <span className="qf-ttl"><b><Link className="qf-stretch" href={locked ? resp : edit}>{f.title}</Link><Chip s={f.status} L={L} /></b>
        <small>{locked ? T("lockedSub") : f.first_label ?? T("noQuestion")}</small></span>
      <span className="qf-cnt"><b className="qf-num">{f.n}</b>{T("responses")}</span>
      <span className="qf-cnt">{f.last_at ? <><span>{T("lastResponse")}</span><span className="qf-num qf-ink">{L === "en" ? whenEn(f.last_at) : whenKo(f.last_at)}</span></> : <span>{T("noResponse")}</span>}</span>
      {manage ? <RowMenu locale={L} title={f.title} label={T("archiveIt")} icon="archive" action={archiveForm.bind(null, ws, siteKey, f.id)} /> : <span />}
    </div>
  );
}
