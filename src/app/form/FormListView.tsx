import Link from "next/link";
import { cookies } from "next/headers";
import { formInstall, whenEn } from "@/lib/install-status";
import { t, type Locale } from "@/lib/i18n";
import InstallChip from "./InstallChip";
import ModuleNudge from "./ModuleNudge";
import { notFound, redirect } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { applyQuery, defaultQuestions, formImports, formQuota, formSites, loadSiteForms, parseQuery, PER_OPTIONS, whenKo, type FormItem } from "@/lib/forms-data";
import Pager from "@/components/console/Pager";
import SitePick from "@/components/console/SitePick";
import Icon from "@/components/console/Icon";
import { archiveForm, createForm, unarchiveForm } from "./actions";
import FormTools from "./FormTools";
import { FormImportButton, FormImportHost, FormImportMenu } from "./FormImport";
import { ImportEmpty } from "@/components/import/ImportWindow";
import NewButton from "./NewButton";
import PerPage from "./PerPage";
import RowMenu from "./RowMenu";
import "@/styles/q-base.css";
import "./form-list.css";
import { planLimit } from "@/lib/plan-table";

const STATUS: Record<string, { cls: string; icon?: string }> = {
  open: { cls: "ok dot" }, closed: { cls: "", icon: "lockForm" }, locked: { cls: "memo", icon: "lockForm" }, archived: { cls: "", icon: "archive" },
};
const Chip = ({ s, L }: { s: string; L: Locale }) => { const c = STATUS[s]; return <span className={`qf-chip ${c.cls}`}>{c.icon && <Icon name={c.icon} />}{t(L, `form.fl.status.${s}`)}</span>; };

// 설문 목록(시안 FormList, FormListMany)과 보관함(FormListArchive). 두 화면은 같은 줄 모양을 쓴다.
export default async function FormListView({ params, searchParams, kind }: { params: Promise<{ ws: string; site: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>; kind: "list" | "archive" }) {
  const { ws, site: siteKey } = await params;
  const sp = await searchParams;
  const here = `/console/${ws}/${siteKey}${kind === "archive" ? "/archive" : ""}`;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(here)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const sites = await formSites(ctx);
  const site = sites.find((s) => s.key === siteKey);
  if (!site) { if (sites[0]) redirect(`/console/${ctx.workspace.slug}/${sites[0].key}`); notFound(); }
  const manage = await canSite(ctx, "form.manage", site.id);
  const base = `/console/${ctx.workspace.slug}`;
  const pickItem = (s: { key: string; name: string; domain?: string | null; icon: string | null }, href: string) => ({ key: s.key, name: s.name, sub: s.domain || null, icon: s.icon, href });
  const L = ctx.locale, T = (k: string, v?: Record<string, string | number>) => t(L, `form.fl.${k}`, v);

  const all = await loadSiteForms(ctx, site);
  const imports = kind === "list" ? await formImports(ctx, all) : null;
  const fresh = new Set(imports?.fresh);
  // 잠긴 워크스페이스와 form.manage 가 없는 멤버에게는 가져오기를 보이지 않는다
  const canImport = kind === "list" && manage && !ctx.workspace.locked_at;
  // 가져오기 창에서 고를 수 있는 사이트
  const importSites = canImport ? (await Promise.all(sites.map(async (s) => ((await canSite(ctx, "form.manage", s.id)) ? { id: s.id, key: s.key, name: s.name } : null)))).filter((s) => s !== null) : [];
  const formLimit = planLimit(ctx.workspace, "form_limit"), free = formLimit !== null;
  const inList = all.filter((f) => f.status !== "archived"), archived = all.filter((f) => f.status === "archived");
  const blocked = (await formQuota(ctx.workspace.id)).blocked; // DB 와 같은 수: 모든 사이트의 설문을 보관한 것까지 센다
  const empty = kind === "list" && !all.length; // 만든 설문이 없는 사이트(기본 설문만)
  const q = parseQuery(sp, kind);
  const page = applyQuery(kind === "list" ? inList : archived, q);
  const link = (over: Record<string, string | number>) => {
    const n = new URLSearchParams(); const cur = { q: q.q, status: q.status, sort: q.sort, per: q.per, ...over };
    for (const [k, v] of Object.entries(cur)) if (v !== "" && v !== undefined) n.set(k, String(v));
    return `${here}?${n}`;
  };
  const showBase = empty || (kind === "list" && !q.q && !q.status && page.page === 1); // 기본 설문은 맨 위에 고정한다(검색, 필터 중에는 숨긴다)
  const dq = defaultQuestions(site);
  const err = sp.error;
  // 설문 모듈을 아직 못 봤고 닫지 않은 사이트에만 넛지를 보인다
  const inst = await formInstall(ctx, site.id);
  const nudge = kind === "list" && !inst.form && !(await cookies()).get(`qf-nudge-${site.key}`);

  // 설문 모듈 권유와 Free 안내. 빈 화면에서는 표 아래에 둔다
  const notes = (<>
    {nudge && <ModuleNudge siteKey={site.key} href={`${base}/${site.key}/install`} title={t(ctx.locale, "form.list.nudge", { site: site.domain || site.name })} body={t(ctx.locale, "form.list.nudgeBody")} go={t(ctx.locale, "form.list.nudgeGo")} close={t(ctx.locale, "form.list.nudgeClose")} />}
    {free && kind === "list" && (
      <div className="qf-note"><Icon name="info" /><span>{T("freeNote")} <a className="qf-link" href="https://quiry.me/#pricing">{T("learnPartner")}</a></span></div>
    )}
  </>);

  return (
    <FormImportHost ws={ctx.workspace.slug} siteId={site.id} sites={importSites} locale={L}>
    <div className="qf-shell">
      <header className="qf-top">
        <SitePick locale={L} current={pickItem(site, `${base}/${site.key}`)} items={sites.map((s) => pickItem(s, `${base}/${s.key}`))} footHref={`/console/${ctx.workspace.slug}/settings/sites/new`} />
        <InstallChip href={`${base}/${site.key}/install`} ok={!!inst.core && !!inst.form} locale={ctx.locale} />
      </header>
      <main className="qf-content"><div className="qf-wrap">
        <header className="qf-head">
          {kind === "list" ? (
            <div><h1>{T("title")}</h1><p className="qf-sub">{T("sub", { name: site.name })}</p></div>
          ) : (
            <div><Link className="qf-back" href={`${base}/${site.key}`}><Icon name="left" />{T("title")}</Link><h1>{T("archive")}</h1><p className="qf-sub">{T("archiveSub")}</p></div>
          )}
          {kind === "list" && manage && (
            <div className="qf-actions">
              <NewButton action={createForm.bind(null, ctx.workspace.slug, site.key)} blocked={blocked} tip={T("freeTip")} locale={L} />
              {canImport && !empty && <FormImportMenu text={{ more: t(L, "import.place.more"), import: T("imp.title"), undo: T("imp.undoMenu") }} blocked={blocked} tip={T("freeTip")} undo={imports?.undo?.import_id} />}
            </div>
          )}
        </header>
        {!empty && notes}
        {err === "limit" && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{T("errLimit")}</span></div>}
        {err === "fail" && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{T("errFail")}</span></div>}
        {free && kind === "archive" && archived.length > 0 && (
          <div className="qf-note warn"><Icon name="warning" /><span>{T("freeArchiveNote")} <a className="qf-link" href="https://quiry.me/#pricing">{T("learnPartner")}</a></span></div>
        )}
        {!empty && (
          <FormTools q={q.q} status={q.status} sort={q.sort} per={q.per} kind={kind} locale={L}
            sorts={(kind === "list" ? ["recent", "created", "name", "count"] : ["archived", "name", "count"]).map((k) => [k, T(`sort.${k}`)] as [string, string])}>
            {kind === "list" && <Link className="qf-btn ghost" href={`${here}/archive`}><Icon name="archive" />{T("archive")}{archived.length > 0 && <span className="qf-num qf-sub"> {archived.length}</span>}</Link>}
          </FormTools>
        )}
        <div className="qf-list" role="list">
          {showBase && (
            <Link className="qf-row" role="listitem" href={`${base}/f/default?site=${site.key}`}>
              <span className="qf-ic base" aria-hidden="true"><Icon name="form" /></span>
              <span className="qf-ttl"><b>{T("base.title")}<span className="qf-chip">{T("base.chip")}</span></b><small>{T("base.desc")}</small></span>
              <span className="qf-cnt"><b className="qf-num">{dq.length}</b>{T("questions")}</span>
              <span className="qf-cnt">{T("usedInWidget")}</span><span />
            </Link>
          )}
          {page.rows.map((f) => <Row key={f.id} L={L} f={f} kind={kind} ws={ctx.workspace.slug} siteKey={site.key} manage={manage} free={free} fresh={fresh.has(f.id)} />)}
          {!page.rows.length && !showBase && <p className="qf-empty">{T(q.q || q.status ? "empty.filtered" : kind === "archive" ? "empty.archive" : "empty.list")}</p>}
        </div>
        {empty ? (<>
          <div className="qf-empty-import">
            <ImportEmpty app="form" title={T("imp.emptyTitle")} sub={T("imp.emptySub")}>
              {canImport && <FormImportButton label={T("imp.title")} blocked={blocked} tip={T("freeTip")} />}
            </ImportEmpty>
          </div>
          {notes}
        </>) : (
          <nav className="qf-foot" aria-label={T("pagesAria")}>
            <span className="qf-num">{kind === "archive" ? T("count", { n: page.total }) : (() => { const unf = !q.q && !q.status, s0 = (page.page - 1) * q.per + 1 + (unf && page.page > 1 ? 1 : 0); return T("range", { total: page.total + (unf ? 1 : 0), from: s0, to: s0 - 1 + page.rows.length + (showBase ? 1 : 0) }); })()}</span>
            <Pager cls="qf" page={page.page} pages={page.pages} href={(n) => link({ page: n })} prev={T("prev")} next={T("next")} />
            <PerPage per={q.per} options={PER_OPTIONS} locale={L} />
          </nav>
        )}
      </div></main>
    </div>
    </FormImportHost>
  );
}

function Row({ L, f, kind, ws, siteKey, manage, free, fresh }: { fresh: boolean; L: Locale; f: FormItem; kind: "list" | "archive"; ws: string; siteKey: string; manage: boolean; free: boolean }) {
  const locked = f.status === "locked", T = (k: string, v?: Record<string, string | number>) => t(L, `form.fl.row.${k}`, v);
  const edit = `/console/${ws}/f/${f.id}`, resp = `${edit}/responses`;
  if (kind === "archive") {
    const day = f.archived_at ? (L === "en" ? whenEn(f.archived_at) : whenKo(f.archived_at)).replace(/^(오늘|Today).*/i, T("today")) : null;
    const who = [[day, f.archived_by_name ? T("archivedBy", { name: f.archived_by_name }) : T("archivedTo")].filter(Boolean).join(" "), free ? T("counts") : null].filter(Boolean).join(" · ");
    return (
      <div className="qf-row ar" role="listitem">
        <span className="qf-ic" aria-hidden="true"><Icon name="form" /></span>
        <span className="qf-ttl"><b>{f.title}<Chip s="archived" L={L} /></b><small>{who}</small></span>
        <span className="qf-cnt"><b className="qf-num">{f.n}</b>{T("responses")}</span>
        <span className="qf-acts"><Link prefetch={false} className="qf-btn outline xs" href={resp}>{T("view")}</Link>
          {manage && <form action={unarchiveForm.bind(null, ws, siteKey, f.id)}><button className="qf-btn outline xs">{T("restore")}</button></form>}</span>
        <span />
      </div>
    );
  }
  return (
    <div className={`qf-row${locked ? " lk" : ""}`} role="listitem">
      <span className="qf-ic" aria-hidden="true"><Icon name="form" /></span>
      <span className="qf-ttl"><b><Link prefetch={false} className="qf-stretch" href={locked ? resp : edit}>{f.title}</Link><Chip s={f.status} L={L} /></b>
        <small>{locked ? T("lockedSub") : fresh ? T("fresh") : f.first_label ?? T("noQuestion")}</small></span>
      <span className="qf-cnt"><b className="qf-num">{fresh ? f.questions : f.n}</b>{fresh ? t(L, "form.fl.questions") : T("responses")}</span>
      <span className="qf-cnt">{fresh ? null : f.last_at ? <><span>{T("lastResponse")}</span><span className="qf-num qf-ink">{L === "en" ? whenEn(f.last_at) : whenKo(f.last_at)}</span></> : <span>{T("noResponse")}</span>}</span>
      {manage ? <RowMenu locale={L} title={f.title} label={T("archiveIt")} icon="archive" action={archiveForm.bind(null, ws, siteKey, f.id)} /> : <span />}
    </div>
  );
}
