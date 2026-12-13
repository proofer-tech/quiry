import Link from "next/link";
import { cookies } from "next/headers";
import { formInstall } from "@/lib/install-status";
import { t } from "@/lib/i18n";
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

const STATUS: Record<string, { text: string; cls: string; icon?: string }> = {
  open: { text: "공개 중", cls: "ok dot" }, closed: { text: "비공개", cls: "", icon: "lockForm" }, locked: { text: "잠김", cls: "memo", icon: "lockForm" }, archived: { text: "보관됨", cls: "", icon: "archive" },
};
const Chip = ({ s }: { s: string }) => { const c = STATUS[s]; return <span className={`qf-chip ${c.cls}`}>{c.icon && <Icon name={c.icon} />}{c.text}</span>; };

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
        <Popover className="qf-sitepick-wrap" summary={<summary className="qf-sitepick" aria-label={`사이트 고르기, 지금 ${site.name}`} aria-haspopup="menu">
          <SiteIcon src={site.icon} name={site.name} /><span>{site.name}</span>{site.domain && <small>{site.domain}</small>}<Icon name="down" /></summary>}>
          <div className="qf-menu qf-sites" role="menu">{sites.map((s) => <Link key={s.id} className="qf-menu-item" role="menuitem" aria-current={s.key === site.key ? "page" : undefined} href={`${base}/${s.key}`}><SiteIcon src={s.icon} name={s.name} /><span>{s.name}</span>{s.domain && <small>{s.domain}</small>}</Link>)}</div>
        </Popover>
        <InstallChip href={`${base}/${site.key}/install`} ok={!!inst.core && !!inst.form} locale={ctx.locale} />
      </header>
      <main className="qf-content"><div className="qf-wrap">
        <header className="qf-head">
          {kind === "list" ? (
            <div><h1>설문</h1><p className="qf-sub">{site.name} 사이트에서 띄우는 설문이에요. 제출되면 quiry 받은 문의로 들어가요.</p></div>
          ) : (
            <div><Link className="qf-back" href={`${base}/${site.key}`}><Icon name="left" />설문</Link><h1>보관함</h1><p className="qf-sub">응답을 받지 않는 설문이에요. 받은 응답과 대화는 그대로 볼 수 있어요.</p></div>
          )}
          {kind === "list" && manage && <div className="qf-actions"><ImportButton ws={ctx.workspace.slug} siteId={site.id} sites={sites.map((s) => ({ id: s.id, name: s.name, domain: s.domain ?? "" }))} blocked={blocked} tip="Free는 설문 1개까지예요" /><NewButton action={createForm.bind(null, ctx.workspace.slug, site.key)} blocked={blocked} tip="Free는 설문 1개까지예요" /></div>}
        </header>
        {nudge && <ModuleNudge siteKey={site.key} href={`${base}/${site.key}/install`} title={t(ctx.locale, "form.list.nudge", { site: site.domain || site.name })} body={t(ctx.locale, "form.list.nudgeBody")} go={t(ctx.locale, "form.list.nudgeGo")} close={t(ctx.locale, "form.list.nudgeClose")} />}
        {err === "limit" && <div className="qf-note warn" role="alert"><Icon name="info" /><span>Free는 설문 1개까지 만들 수 있어요.</span></div>}
        {err === "fail" && <div className="qf-note warn" role="alert"><Icon name="info" /><span>설문을 만들지 못했어요. 잠시 뒤 다시 해 주세요.</span></div>}
        {free && kind === "list" && (
          <div className="qf-note"><Icon name="info" /><span>Free는 설문 1개까지 쓸 수 있어요. 보관한 설문도 세고, 기본 설문은 세지 않아요. <a className="qf-link" href="https://quiry.me/#pricing">Partner 알아보기</a></span></div>
        )}
        {free && kind === "archive" && archived.length > 0 && (
          <div className="qf-note warn"><Icon name="warning" /><span>Free는 보관한 설문도 1개 한도에 들어가요. 새 설문을 만들려면 보관한 설문을 지우거나 Partner로 바꿔 주세요. <a className="qf-link" href="https://quiry.me/#pricing">Partner 알아보기</a></span></div>
        )}
        <FormTools q={q.q} status={q.status} sort={q.sort} per={q.per} kind={kind}
          sorts={kind === "list" ? [["recent", "최근 응답순"], ["created", "만든 순"], ["name", "이름순"], ["count", "응답 많은 순"]] : [["archived", "최근 보관순"], ["name", "이름순"], ["count", "응답 많은 순"]]}>
          {kind === "list" && <Link className="qf-btn ghost" href={`${here}/archive`}><Icon name="archive" />보관함{archived.length > 0 && <span className="qf-num qf-sub"> {archived.length}</span>}</Link>}
        </FormTools>
        <div className="qf-list" role="list">
          {showBase && (
            <Link className="qf-row" role="listitem" href={`${base}/f/default?site=${site.key}`}>
              <span className="qf-ic base" aria-hidden="true"><Icon name="form" /></span>
              <span className="qf-ttl"><b>기본 설문<span className="qf-chip">기본</span></b><small>위젯에서 이름과 연락처를 받는 설문이에요. 고쳐 볼 수 있지만 저장되지 않아요.</small></span>
              <span className="qf-cnt"><b className="qf-num">{dq.length}</b>질문</span>
              <span className="qf-cnt">위젯에서 씀</span><span />
            </Link>
          )}
          {page.rows.map((f) => <Row key={f.id} f={f} kind={kind} ws={ctx.workspace.slug} siteKey={site.key} manage={manage} free={free} />)}
          {!page.rows.length && !showBase && <p className="qf-empty">{q.q || q.status ? "조건에 맞는 설문이 없어요." : kind === "archive" ? "보관한 설문이 없어요." : "아직 설문이 없어요."}</p>}
        </div>
        <nav className="qf-foot" aria-label="설문 페이지">
          <span className="qf-num">{kind === "archive" ? `${page.total}개` : (() => { const unf = !q.q && !q.status, s0 = (page.page - 1) * q.per + 1 + (unf && page.page > 1 ? 1 : 0); return `${page.total + (unf ? 1 : 0)}개 중 ${s0}-${s0 - 1 + page.rows.length + (showBase ? 1 : 0)}`; })()}</span>
          <div className="qf-pg">
            {page.page > 1 ? <Link className="qf-pb" aria-label="이전 페이지" href={link({ page: page.page - 1 })}><Icon name="left" /></Link> : <span className="qf-pb" aria-label="이전 페이지" aria-disabled="true"><Icon name="left" /></span>}
            {Array.from({ length: page.pages }, (_, i) => i + 1).filter((n) => n === 1 || n === page.pages || Math.abs(n - page.page) <= 1).map((n, i, a) => (
              <span key={n} style={{ display: "contents" }}>{i > 0 && n - a[i - 1] > 1 && <span className="qf-gap">…</span>}
                <Link className="qf-pb qf-num" href={link({ page: n })} aria-current={n === page.page ? "page" : undefined}>{n}</Link></span>
            ))}
            {page.page < page.pages ? <Link className="qf-pb" aria-label="다음 페이지" href={link({ page: page.page + 1 })}><Icon name="chevronRight" /></Link> : <span className="qf-pb" aria-label="다음 페이지" aria-disabled="true"><Icon name="chevronRight" /></span>}
          </div>
          <PerPage per={q.per} options={PER_OPTIONS} />
        </nav>
      </div></main>
    </div>
  );
}

function Row({ f, kind, ws, siteKey, manage, free }: { f: FormItem; kind: "list" | "archive"; ws: string; siteKey: string; manage: boolean; free: boolean }) {
  const locked = f.status === "locked";
  const edit = `/${ws}/f/${f.id}`, resp = `${edit}/responses`;
  if (kind === "archive") {
    const who = [[f.archived_at ? whenKo(f.archived_at).replace(/^오늘.*/, "오늘") : null, f.archived_by_name ? `${f.archived_by_name} 님이 보관` : "보관함으로 옮김"].filter(Boolean).join(" "), free ? "1개 한도에 들어감" : null].filter(Boolean).join(" · ");
    return (
      <div className="qf-row ar" role="listitem">
        <span className="qf-ic" aria-hidden="true"><Icon name="form" /></span>
        <span className="qf-ttl"><b>{f.title}<Chip s="archived" /></b><small>{who}</small></span>
        <span className="qf-cnt"><b className="qf-num">{f.n}</b>응답</span>
        <span className="qf-acts"><Link className="qf-btn outline xs" href={resp}>응답 보기</Link>
          {manage && <form action={unarchiveForm.bind(null, ws, siteKey, f.id)}><button className="qf-btn outline xs">꺼내기</button></form>}</span>
        <span />
      </div>
    );
  }
  return (
    <div className={`qf-row${locked ? " lk" : ""}`} role="listitem">
      <span className="qf-ic" aria-hidden="true"><Icon name="form" /></span>
      <span className="qf-ttl"><b><Link className="qf-stretch" href={locked ? resp : edit}>{f.title}</Link><Chip s={f.status} /></b>
        <small>{locked ? "Partner가 되면 다시 열려요. 받은 응답은 볼 수 있어요." : f.first_label ?? "질문이 없어요."}</small></span>
      <span className="qf-cnt"><b className="qf-num">{f.n}</b>응답</span>
      <span className="qf-cnt">{f.last_at ? <><span>마지막 응답</span><span className="qf-num qf-ink">{whenKo(f.last_at)}</span></> : <span>아직 응답이 없어요</span>}</span>
      {manage ? <RowMenu title={f.title} label="보관하기" icon="archive" action={archiveForm.bind(null, ws, siteKey, f.id)} /> : <span />}
    </div>
  );
}
