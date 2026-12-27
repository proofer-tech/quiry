import { baseUrl } from "@/lib/base-url";
import { servicesOn } from "@/lib/services-on";
import { Suspense } from "react";
import { consoleTitle } from "@/lib/console-title";
import Link from "next/link";
import { INTL_LOCALE, t, tn, type Locale } from "@/lib/i18n";
import { requireAccount } from "@/lib/console-auth";
import { lockedCount, membersOf } from "@/lib/console-data";
import PartnerDialog from "@/components/console/PartnerDialog";
import { contactsPage, consentFilterOptions, importCells, savedSearches, sitesOf, VIEWS, fmtDuration, type ContactQuery } from "@/lib/crm-data";
import { fmtShort, initial } from "@/components/console/fmt";
import ContactLink from "@/components/console/ContactLink";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import SiteIcon from "@/components/console/SiteIcon";
import { ContactsBodySkeleton, ContactsSideSkeleton } from "@/components/console/Skeleton";
import AutoForm from "@/components/console/crm/AutoForm";
import BulkTags from "@/components/console/crm/BulkTags";
import TagPicker from "@/components/console/crm/TagPicker";
import FieldRange from "@/components/console/crm/FieldRange";
import ColumnPicker from "@/components/console/crm/ColumnPicker";
import { SEND_ROUTES } from "@/lib/send-routes";
import { CONSENT_CHANNELS, CONSENT_STATUSES, parseConsent, consentParams } from "@/lib/consent-filter";
import { deleteSearch, saveSearch, setContactColumns } from "./actions";
import { ContactsImportButton, ContactsImportHost, ContactsImportMenu } from "./ContactsImport";
import { ImportEmpty } from "@/components/import/ImportWindow";
import "@/components/import/import.css";
import { importDialogText } from "@/lib/import-props";
import { recentImports } from "@/lib/import-store";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

const STATUS: [string, string][] = [["open", "console.common.status.open"], ["waiting", "console.common.waitingForReply"], ["snoozed", "console.common.status.snoozed"], ["closed", "console.common.status.closed"], ["none", "console.contacts.status.none"]];
const SEEN: [string, string][] = [["", "common.all"], ["today", "console.contacts.period.today"], ["7d", "console.contacts.period.7d"], ["30d", "console.contacts.period.30d"]];
const FIRST: [string, string][] = [["", "common.all"], ["7d", "console.contacts.period.7d"], ["30d", "console.contacts.period.30d"], ["90d", "console.contacts.period.90d"]];
const CONTACT: [string, string][] = [["email", "console.contacts.contactFacet.hasEmail"], ["phone", "console.contacts.contactFacet.hasMobile"], ["verified", "console.common.verified"]];
const SRC: [string, string][] = [["widget", "console.common.widget"], ["channeltalk", "console.common.channelTalk"], ["import", "console.common.import"]];
const SORT: [string, string][] = [["seen", "console.contacts.sort.seen"], ["conv", "console.contacts.sort.conv"], ["first", "console.contacts.sort.first"], ["name", "console.contacts.sort.name"]];
const PER_PAGE = 300;
const MULTI = ["site", "st", "who", "ct", "src", "sm", "cch", "cst"] as const;

export const generateMetadata = consoleTitle("console.contacts.title");

// 고객 목록: 왼쪽 검색과 필터, 오른쪽 결과
export default async function Contacts({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<SP> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}`, { allowOverLimit: true });
  if (!ctx.can("contact.read")) return <div className="q-card q-shell"><div className="q-empty-page">{t(ctx.locale, "console.contacts.noPermission")}</div></div>;

  // 필터를 바꿀 때는 key 를 두지 않아 이전 결과가 새 결과로 바로 바뀐다(필터 열이 조회 결과로 그려지므로 통째로 비우면 깜빡인다)
  return (
    <Suspense fallback={<ContactsFallback locale={ctx.locale} />}>
      <ContactsBody ws={ws} sp={sp} ctx={ctx} />
    </Suspense>
  );
}

// 조회 중에는 표 몸통만 스켈레톤으로 둔다(필터 열은 조회 결과가 있어야 그려진다)
function ContactsFallback({ locale }: { locale: Locale }) {
  return (
    <div className="q-card q-shell q-crm">
      <ContactsSideSkeleton locale={locale} />
      <section className="q-res" aria-label={t(locale, "console.common.customerList")}><header className="q-res-head"><h1>{t(locale, "console.contacts.title")}</h1></header><ContactsBodySkeleton /></section>
    </div>
  );
}

type Ctx = Awaited<ReturnType<typeof requireAccount>>;
async function ContactsBody({ ws, sp, ctx }: { ws: string; sp: SP; ctx: Ctx }) {
  const L = ctx.locale;
  const lab = (list: [string, string][], k: string | undefined, fallback = "") => { const e = list.find(([x]) => x === k); return e ? t(L, e[1]) : fallback; };
  const f: ContactQuery = {
    q: one(sp.q), sites: list(sp.site), status: list(sp.st), who: list(sp.who), seen: one(sp.seen), contact: list(sp.ct), src: list(sp.src),
    drafts: one(sp.draft) === "1", first: one(sp.first), view: one(sp.view) ?? "all", sort: one(sp.sort) ?? "seen", imp: one(sp.imp),
    sendMail: list(sp.sm), consent: servicesOn(ctx.workspace.settings).send ? parseConsent(sp) : undefined, tags: one(sp.tag)?.split(",").filter(Boolean) ?? [], tagAll: one(sp.tagm) === "all",
    fields: Object.fromEntries(Object.entries(sp).filter(([k]) => k.startsWith("f.")).flatMap(([k, v]) => (one(v) ? [[k.slice(2), one(v)!]] : []))),
  };
  // 조건을 바꾸면 첫 쪽으로 돌아간다(href 가 page 를 싣지 않는다)
  const pageNo = Math.max(1, Math.floor(Number(one(sp.page))) || 1);
  const [{ rows, total, draftCount, matched, viewCounts, facets, tagList, fieldDefs, columns, consentCounts, consentGranted, acts }, sites, members, saved, consentItems] = await Promise.all([contactsPage(ctx, f, { activity: true, offset: (pageNo - 1) * PER_PAGE, limit: PER_PAGE }), sitesOf(ctx), membersOf(ctx), savedSearches(ctx), servicesOn(ctx.workspace.settings).send ? consentFilterOptions(ctx) : Promise.resolve([])]);
  const siteOf = new Map(sites.map((s) => [s.id, s]));
  const multiSite = new Set(consentItems.map((i) => i.widget_id)).size > 1;
  const nameOf = (id: string) => { const m = members.find((x) => x.id === id); return m?.name ?? m?.email ?? t(L, "console.common.memberFallback"); };
  const base = `/console/${ws}`;

  // 현재 조건에서 값 하나를 빼거나 바꾼 주소
  const href = (patch: Record<string, string | string[] | null>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string[]> = {
      q: list(sp.q), site: f.sites!, st: f.status!, who: f.who!, seen: list(sp.seen), ct: f.contact!, src: f.src!, sm: f.sendMail!, first: list(sp.first), ...consentParams(f.consent), imp: f.imp ? [f.imp] : [],
      draft: f.drafts ? ["1"] : [], view: f.view === "all" ? [] : [f.view!], sort: f.sort === "seen" ? [] : [f.sort!],
      tag: f.tags!.length ? [f.tags!.join(",")] : [], tagm: f.tagAll && f.tags!.length > 0 ? ["all"] : [],
      ...Object.fromEntries(Object.entries(f.fields!).map(([id, v]) => [`f.${id}`, [v]])),
    };
    for (const [k, v] of Object.entries(patch)) cur[k] = v === null ? [] : Array.isArray(v) ? v : [v];
    for (const [k, vs] of Object.entries(cur)) vs.forEach((v) => p.append(k, v));
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const canTag = ctx.can("contact.edit");
  const tagOf = new Map(tagList.map((x) => [x.id, x]));
  const withoutTag = (id: string) => href({ tag: f.tags!.filter((x) => x !== id).join(",") || null });
  const fieldChip = (d: (typeof fieldDefs)[number], v: string) => {
    const nm = d.name;
    if (d.kind === "text" || d.kind === "link") return t(L, "console.contacts.chip.fieldContains", { field: nm, value: v });
    if (d.kind === "select") return t(L, "console.contacts.chip.fieldIs", { field: nm, value: v });
    const [a, b] = v.includes("..") ? v.split("..") : [v, v];
    return a && b ? (a === b ? t(L, "console.contacts.chip.fieldIs", { field: nm, value: a }) : t(L, "console.contacts.chip.fieldRange", { field: nm, from: a, to: b })) : a ? t(L, "console.contacts.chip.fieldFrom", { field: nm, value: a }) : t(L, "console.contacts.chip.fieldTo", { field: nm, value: b });
  };
  const condDefs = fieldDefs.filter((d) => f.fields![d.id] || list(sp.fadd).includes(d.id));
  const without = (k: (typeof MULTI)[number], v: string) => href({ [k]: list(sp[k]).filter((x) => x !== v) });

  const consentItem = consentItems.find((i) => i.id === f.consent?.item);
  const consentChip = () => {
    const c = f.consent!;
    const parts = [consentItem!.name, ...c.channels.map((v) => t(L, `send.channel.${v}`)), ...c.statuses.map((v) => t(L, `send.consent.${v}`))];
    if (c.site) parts.push(t(L, "console.contacts.chip.site", { name: siteOf.get(c.site)?.name ?? t(L, "console.contacts.unknown") }));
    if (c.version) parts.push(c.version);
    return `${t(L, "send.consent.title")}: ${parts.join(" · ")}`;
  };
  // 가져오기 자리: 권한이 없거나 잠긴 워크스페이스에서는 보이지 않는다
  const open = !ctx.workspace.locked_at && !ctx.workspace.deleted_at;
  const canImport = open && ctx.can("contact.edit");
  const exportHref = open && ctx.can("workspace.export") ? `/api/console/${ws}/export?format=csv` : undefined;
  const importLabels = canImport ? importDialogText(L, "lead") : null;
  const [recent, cells] = await Promise.all([
    canImport && total > 0 ? recentImports({ ws: ctx.workspace.id, canTerm: ctx.can("term.write"), canEnableTerm: ctx.can("term.write") && ctx.can("workspace.settings") }).then((l) => l.find((r) => r.undo_until)) : undefined,
    f.imp ? importCells(ctx.workspace.id, rows.filter((r) => !r.locked).map((r) => r.id)) : null,
  ]);
  const adText = (id: string) => { const c = cells?.get(id); return !c ? "-" : c.ad.length ? c.ad.map((v) => t(L, `send.channel.${v}`)).join(", ") : c.optedOut ? t(L, "import.place.optedOut") : "-"; };
  const day = new Intl.DateTimeFormat(INTL_LOCALE[L], { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric" });
  const termsText = (id: string) => { const at = cells?.get(id)?.termsAt; return at ? day.format(new Date(at)) : "-"; };
  const num = (n: number) => n.toLocaleString(INTL_LOCALE[L]);

  const chips: { label: string; to: string; tag?: string }[] = [
    ...(f.imp ? [{ label: t(L, "import.place.chip"), to: href({ imp: null }) }] : []),
    ...(f.drafts ? [{ label: t(L, "console.contacts.chip.draft"), to: href({ draft: null }) }] : []),
    ...(f.q ? [{ label: t(L, "console.contacts.chip.search", { query: f.q }), to: href({ q: null }) }] : []),
    ...f.sites!.map((v) => ({ label: t(L, "console.contacts.chip.site", { name: siteOf.get(v)?.name ?? t(L, "console.contacts.unknown") }), to: without("site", v) })),
    ...f.tags!.flatMap((v) => (tagOf.get(v) ? [{ label: t(L, "console.contacts.chip.tag", { name: tagOf.get(v)!.name }), to: withoutTag(v), tag: tagOf.get(v)!.color }] : [])),
    ...fieldDefs.filter((d) => f.fields![d.id]).map((d) => ({ label: fieldChip(d, f.fields![d.id]), to: href({ [`f.${d.id}`]: null }) })),
    ...f.status!.map((v) => ({ label: lab(STATUS, v, v), to: without("st", v) })),
    ...f.sendMail!.map((v) => ({ label: `${t(L, "send.filter.title")}: ${t(L, `send.filter.${v}`)}`, to: without("sm", v) })),
    ...(f.consent && consentItem ? [{ label: consentChip(), to: href(consentParams(undefined)) }] : []),
    ...f.who!.map((v) => ({ label: t(L, "console.contacts.chip.assignee", { name: nameOf(v) }), to: without("who", v) })),
    ...(f.seen ? [{ label: t(L, "console.contacts.chip.lastSeen", { period: lab(SEEN, f.seen) }), to: href({ seen: null }) }] : []),
    ...f.contact!.map((v) => ({ label: lab(CONTACT, v, v), to: without("ct", v) })),
    ...f.src!.map((v) => ({ label: t(L, "console.contacts.chip.source", { source: lab(SRC, v, v) }), to: without("src", v) })),
    ...(f.first ? [{ label: t(L, "console.contacts.chip.firstVisit", { period: lab(FIRST, f.first) }), to: href({ first: null }) }] : []),
  ];

  const Check = ({ name, value, label, n, checked, icon }: { name: string; value: string; label: string; n?: number; checked: boolean; icon?: React.ReactNode }) => (
    <label className={`q-nav-item q-opt${checked ? " on" : ""}`}><input type="checkbox" name={name} value={value} defaultChecked={checked} />{icon}<span>{label}</span>{n !== undefined && <span className="n">{n}</span>}</label>
  );
  const Radio = ({ name, value, label, checked, n }: { name: string; value: string; label: string; checked: boolean; n?: number }) => (
    <label className={`q-nav-item q-opt${checked ? " on" : ""}`}><input type="radio" name={name} value={value} defaultChecked={checked} /><span>{label}</span>{n !== undefined && <span className="n">{n}</span>}</label>
  );
  const Sec = ({ title, count, value, open, children }: { title: string; count?: number; value?: string; open?: boolean; children: React.ReactNode }) => (
    <details className="q-side-sec" open={open || !!count}>
      <summary className="q-side-label">{title}{value ? <span className="cnt">{value}</span> : count ? <span className="cnt">{tn(L, "console.contacts.selectedCount", count)}</span> : null}<Icon name="chevronDown" /></summary>
      <div className="q-side-group">{children}</div>
    </details>
  );
  const SHOWN = 4;
  const siteItems = sites.map((s) => <Check key={s.id} name="site" value={s.id} label={s.name} checked={f.sites!.includes(s.id)} n={facets.sites[s.id] ?? 0} icon={<span className="q-fav" aria-hidden="true"><SiteIcon src={s.favicon} name={s.name} /></span>} />);
  const hiddenSelected = sites.slice(SHOWN).some((s) => f.sites!.includes(s.id));

  const nFilters = chips.length;
  const search = (
    <div>
      <label className="q-search">
        <Icon name="search" />
        <span className="sr-only">{t(L, "console.contacts.searchLabel")}</span>
        <input type="search" name="q" defaultValue={f.q ?? ""} placeholder={t(L, ctx.can("contact.pii.read") ? "console.contacts.searchPlaceholderPii" : "console.contacts.searchPlaceholder")} />
      </label>
    </div>
  );
  // 임시 저장까지 없고 필터도 없을 때만 가져오기를 권한다. 왼쪽 필터 칸은 비운다(시안 ImportGuide)
  if (total === 0 && draftCount === 0 && nFilters === 0 && f.view === "all") return (
    <ContactsImportHost ws={ws} labels={importLabels}>
      <div className="q-card q-shell q-crm">
        <form action={base} className="q-side q-fside-form" role="search"><h1>{t(L, "console.contacts.title")}</h1>{search}</form>
        <section className="q-res" aria-label={t(L, "console.common.customerList")}>
          <ImportEmpty app="lead" title={t(L, "import.place.emptyTitle")} sub={t(L, "import.place.emptySub")}>
            {canImport && <ContactsImportButton label={t(L, "import.place.import")} />}
          </ImportEmpty>
        </section>
        {one(sp.lock) && <PartnerDialog locale={L} kind="contacts" n={await lockedCount(ctx.workspace.id)} note="contacts" closeHref={href({})} />}
      </div>
    </ContactsImportHost>
  );
  return (
    <ContactsImportHost ws={ws} labels={importLabels} imp={f.imp}>
    <div className="q-card q-shell q-crm">
      {/* 1023 이하: 체크박스 하나로 서랍을 연다(JS 없음). 폼 밖에 두어 AutoForm 의 change 제출을 타지 않는다 */}
      <input type="checkbox" id="crm-fdr" className="q-fdr-t sr-only" aria-label={t(L, "console.contacts.filters")} />
      <label htmlFor="crm-fdr" className="q-fdr-bd" aria-hidden="true" />
      <AutoForm action={base} className="q-side q-fside-form" aria-label={t(L, "console.contacts.filtersLabel")}>
        {f.view !== "all" && <input type="hidden" name="view" value={f.view} />}
        {f.sort !== "seen" && <input type="hidden" name="sort" value={f.sort} />}
        {f.imp && <input type="hidden" name="imp" value={f.imp} />}
        <h1>{t(L, "console.contacts.title")}</h1>
        {search}
        <label htmlFor="crm-fdr" className="q-btn outline q-fdr-open" role="button" aria-label={t(L, "console.contacts.filterBtn", { n: nFilters })}><Icon name="sliders" />{t(L, "console.contacts.filters")}{nFilters > 0 && <b>{nFilters}</b>}</label>
        <div className="q-fdr">
        <div className="q-fdr-head"><b>{t(L, "console.contacts.filters")}</b><label htmlFor="crm-fdr" className="q-btn ghost icon" role="button" aria-label={t(L, "common.close")}><Icon name="x" /></label></div>
        <div className="q-side-body">
          <Sec title={t(L, "console.contacts.draft.facet")} count={f.drafts ? 1 : 0} open>
            <Check name="draft" value="1" label={t(L, "console.contacts.draft.filter")} checked={!!f.drafts} n={draftCount} />
            <p className="q-side-help">{t(L, "console.contacts.draft.help")}</p>
          </Sec>
          <Sec title={t(L, "console.common.sites")} count={f.sites!.length} open>
            {siteItems.slice(0, SHOWN)}
            {sites.length > SHOWN && <details className="q-more-wrap" open={hiddenSelected}><summary className="q-more">{t(L, "console.contacts.moreSites", { n: sites.length - SHOWN })}</summary>{siteItems.slice(SHOWN)}</details>}
          </Sec>
          {tagList.length > 0 && (
            <Sec title={t(L, "console.common.tags")} count={f.tags!.length} open>
              <TagPicker selected={f.tags!} tags={tagList.map((x) => ({ id: x.id, name: x.name, color: x.color, n: facets.tags[x.id] ?? 0 }))} />
              {f.tags!.length > 0 && <div className="q-mode" role="group" aria-label={t(L, "console.contacts.tagModeLabel")}>
                <label className={f.tagAll ? "" : "on"}><input type="radio" name="tagm" value="" defaultChecked={!f.tagAll} />{t(L, "console.contacts.tagMode.any")}</label>
                <label className={f.tagAll ? "on" : ""}><input type="radio" name="tagm" value="all" defaultChecked={f.tagAll} />{t(L, "console.contacts.tagMode.all")}</label>
              </div>}
              <a href={`${baseUrl()}/console/${ws}/settings/app/lead/fields?app=lead`} className="q-more">{t(L, "console.contacts.tagManage")}</a>
            </Sec>
          )}
          {fieldDefs.length > 0 && (
            <Sec title={t(L, "console.contacts.facet.fields")} count={Object.keys(f.fields!).length} open={condDefs.length > 0}>
              <div className="q-fcond">
                {condDefs.map((d) => {
                  const v = f.fields![d.id] ?? "";
                  return (
                    <label key={d.id} className="q-fcond-row"><span>{d.name}</span>
                      {d.kind === "number" || d.kind === "date" ? <FieldRange id={d.id} kind={d.kind} value={v} from={t(L, "console.contacts.rangeFrom", { field: d.name })} to={t(L, "console.contacts.rangeTo", { field: d.name })} />
                        : d.kind === "select" ? <select name={`f.${d.id}`} className="q-input sm" defaultValue={v}><option value="">{t(L, "common.all")}</option>{(d.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select>
                          : <input type="text" name={`f.${d.id}`} className="q-input sm" defaultValue={v} aria-label={t(L, "console.contacts.fieldValue", { field: d.name })} />}
                    </label>
                  );
                })}
                {fieldDefs.length > condDefs.length && (
                  <details className="q-more-wrap"><summary className="q-more">{t(L, "console.contacts.addCondition")}</summary>
                    {fieldDefs.filter((d) => !condDefs.includes(d)).map((d) => <Link key={d.id} className="q-more" href={href({ fadd: [...list(sp.fadd), d.id] })}>{d.name}</Link>)}
                  </details>
                )}
              </div>
            </Sec>
          )}
          <Sec title={t(L, "console.contacts.facet.status")} count={f.status!.length} open>
            {STATUS.map(([k, l]) => <Check key={k} name="st" value={k} label={t(L, l)} checked={f.status!.includes(k)} n={facets.status[k] ?? 0} />)}
          </Sec>
          {members.length > 0 && (
            <Sec title={t(L, "console.common.assignee")} count={f.who!.length}>
              {members.map((m) => <Check key={m.id} name="who" value={m.id} label={m.name ?? m.email} checked={f.who!.includes(m.id)} n={facets.who[m.id] ?? 0} />)}
            </Sec>
          )}
          <Sec title={t(L, "console.common.lastSeen")} count={f.seen ? 1 : 0} value={f.seen ? lab(SEEN, f.seen) : undefined}>
            {SEEN.map(([k, l]) => <Radio key={k} name="seen" value={k} label={t(L, l)} checked={(f.seen ?? "") === k} />)}
          </Sec>
          <Sec title={t(L, "console.common.contactInfo")} count={f.contact!.length}>
            {CONTACT.map(([k, l]) => <Check key={k} name="ct" value={k} label={t(L, l)} checked={f.contact!.includes(k)} n={facets.contact[k] ?? 0} />)}
          </Sec>
          {servicesOn(ctx.workspace.settings).send && (
            <>
              <Sec title={t(L, "send.consent.title")} count={f.consent ? 1 : 0}>
                {consentItems.map((i) => <Radio key={i.id} name="ci" value={i.id} label={multiSite && i.site ? `${i.name} (${i.site})` : i.name} checked={f.consent?.item === i.id} n={consentGranted[i.id] ?? 0} />)}
                {f.consent && consentItem && (
                  <>
                    {CONSENT_CHANNELS.map((k) => <Check key={k} name="cch" value={k} label={t(L, `send.channel.${k}`)} checked={f.consent!.channels.includes(k)} />)}
                    {CONSENT_STATUSES.map((k) => <Check key={k} name="cst" value={k} label={t(L, `send.consent.${k}`)} checked={f.consent!.statuses.includes(k)} n={consentCounts[k]} />)}
                    <select name="csite" className="q-input sm" defaultValue={f.consent.site ?? ""} aria-label={t(L, "send.consent.site")}><option value="">{t(L, "send.consent.siteAll")}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                    <select name="cver" className="q-input sm" defaultValue={f.consent.version ?? ""} aria-label={t(L, "send.consent.version")}><option value="">{t(L, "send.consent.versionAll")}</option>{consentItem.versions.map((v) => <option key={v} value={v}>{v}</option>)}</select>
                  </>
                )}
                <a className="q-nav-item" href={SEND_ROUTES.termItem(ctx.workspace.slug)}><span>{t(L, "send.consent.manage")}</span></a>
              </Sec>
              <Sec title={t(L, "send.filter.title")} count={f.sendMail!.length}>
                {(["off", "bounced"] as const).map((k) => <Check key={k} name="sm" value={k} label={t(L, `send.filter.${k}`)} checked={f.sendMail!.includes(k)} n={facets.sendMail[k] ?? 0} />)}
              </Sec>
            </>
          )}
          <Sec title={t(L, "console.common.source")} count={f.src!.length}>
            {SRC.map(([k, l]) => <Check key={k} name="src" value={k} label={t(L, l)} checked={f.src!.includes(k)} n={facets.src[k] ?? 0} />)}
          </Sec>
          <Sec title={t(L, "console.common.firstVisit")} count={f.first ? 1 : 0} value={f.first ? lab(FIRST, f.first) : undefined}>
            {FIRST.map(([k, l]) => <Radio key={k} name="first" value={k} label={t(L, l)} checked={(f.first ?? "") === k} />)}
          </Sec>
        </div>
        <div className="q-side-foot">
          <Link className="q-btn outline" href={base}>{t(L, "console.contacts.reset")}</Link>
          {saved ? <button className="q-btn outline" formAction={saveSearch.bind(null, ws, chips.map((c) => c.label).join(", ") || t(L, "console.contacts.savedSearchAllName"))}>{t(L, "console.contacts.saveSearch")}</button> : <button className="q-btn q-fdr-desk">{t(L, "common.search")}</button>}
          <button className="q-btn q-fdr-show">{t(L, "console.contacts.viewResults", { count: matched })}</button>
        </div>
        </div>
      </AutoForm>

      <section className="q-res" aria-label={t(L, "console.common.customerList")}>
        <header className="q-res-head">
          <span className="q-muted q-num">{f.imp ? t(L, "console.contacts.matchedCount", { matched: num(matched), total: num(total) }) : f.drafts ? t(L, "console.contacts.matchedDraftCount", { matched, total, drafts: draftCount }) : matched === total ? tn(L, "console.contacts.totalCount", total) : t(L, "console.contacts.matchedCount", { matched, total })}</span>
          <div className="end">
          {(canImport || exportHref) && total > 0 && <ContactsImportMenu text={{ more: t(L, "import.place.more"), import: t(L, "import.place.import"), export: t(L, "import.place.export"), undo: t(L, "import.place.undo") }} canImport={canImport} exportHref={exportHref} recent={recent && { id: recent.import_id, contacts: recent.contacts }} />}
          {!f.imp && <ColumnPicker label={t(L, "console.contacts.columns")} empty={t(L, "console.contacts.columnsNone")} fields={fieldDefs} on={columns.map((d) => d.id)} action={setContactColumns.bind(null, ws)} />}
          <AutoForm action={base} className="end">
            {Object.entries(sp).filter(([k]) => k !== "sort" && k !== "page").flatMap(([k, v]) => list(v).map((x, i) => <input key={`${k}${i}`} type="hidden" name={k} value={x} />))}
            <label className="sr-only" htmlFor="crm-sort">{t(L, "console.contacts.sort")}</label>
            <select id="crm-sort" name="sort" className="q-input sm" defaultValue={f.sort}>{SORT.map(([k, l]) => <option key={k} value={k}>{t(L, l)}</option>)}</select>
            <noscript><button className="q-btn outline">{t(L, "console.contacts.sort")}</button></noscript>
          </AutoForm>
          </div>
        </header>
        <BulkTags ws={ws} locale={L} tags={tagList.map((x) => ({ id: x.id, name: x.name, color: x.color }))} rows={canTag ? rows.filter((r) => !r.locked).map((r) => ({ id: r.id, tags: r.tags.map((x) => x.id) })) : []}
          before={<>
        <nav className="q-spots" aria-label={t(L, "console.contacts.quickViews")}>
          {VIEWS.map(([k, l]) => (
            <Link key={k} href={href({ view: k === "all" ? null : k })} className="q-spot" aria-current={f.view === k ? "page" : undefined}>{t(L, l)} <b>{viewCounts[k] ?? 0}</b></Link>
          ))}
        </nav>
        {saved && saved.length > 0 && (
          <div className="q-active" aria-label={t(L, "console.contacts.savedSearches")}>
            {t(L, "console.contacts.savedSearches")}
            {saved.map((x) => (
              <span key={x.id} className="q-pill">
                <Link href={x.query ? `${base}?${x.query}` : base}>{x.name}</Link>
                <form action={deleteSearch.bind(null, ws, x.id)}><button className="q-pill-x" aria-label={t(L, "console.contacts.deleteSavedSearch", { name: x.name })}><Icon name="x" /></button></form>
              </span>
            ))}
          </div>
        )}
        {!f.drafts && draftCount > 0 && <p className="q-draft-hint"><span>{tn(L, "console.contacts.draft.hint", draftCount)}</span><Link href={href({ draft: "1" })}>{t(L, "console.contacts.draft.filter")}</Link></p>}
        {chips.length > 0 && (
          <div className="q-active" aria-label={t(L, "console.contacts.appliedFilters")}>
            {t(L, "console.contacts.filters")}
            {chips.map((c) => <Link key={c.label} href={c.to} className={`q-pill${c.tag ? ` q-tag ${c.tag}` : ""}`}>{c.label}<Icon name="x" label={t(L, "console.contacts.removeFilter")} /></Link>)}
            <Link href={href({ imp: null, q: null, draft: null, site: null, st: null, who: null, seen: null, ct: null, src: null, first: null, tag: null, tagm: null, ...Object.fromEntries(Object.keys(f.fields!).map((id) => [`f.${id}`, null])) })} className="q-link">{t(L, "console.contacts.clearAll")}</Link>
          </div>
        )}
          </>}>
        <div className="q-res-body">
          {rows.length === 0 ? (
            <p className="q-empty">{t(L, total === 0 && !f.imp ? "console.contacts.empty" : "console.contacts.noMatch")}</p>
          ) : (
            <table className="q-table q-crm-table">
              <thead><tr>{canTag && <th className="sel"><input type="checkbox" data-sel-all aria-label={t(L, "console.contacts.bulk.selectAll")} /></th>}<th>{t(L, "console.common.customer")}</th>{f.imp ? <><th>{t(L, "console.common.sites")}</th><th>{t(L, "import.place.ad")}</th><th>{t(L, "import.place.terms")}</th><th>{t(L, "console.common.source")}</th></> : <><th>{t(L, "console.common.tags")}</th><th>{t(L, "console.common.sites")}</th><th>{t(L, "console.contacts.lastActivity")}</th><th>{t(L, "console.common.lastSeen")}</th><th>{t(L, "console.common.firstVisit")}</th><th>{t(L, "console.common.source")}</th>{columns.map((d) => <th key={d.id} className="c-fld">{d.name}</th>)}</>}</tr></thead>
              <tbody>
                {rows.map((r) => {
                  if (r.locked) return (
                    <tr key={r.id} className="locked">
                      {canTag && <td className="sel" />}
                      <td className="c-who">
                        <Link href={href({ lock: "1" })} className="q-who" aria-label={t(L, "limit.lockedContactLabel")}>
                          <span className="q-av lock" aria-hidden="true"><Icon name="lock" /></span>
                          <span className="q-who-t"><b>{t(L, "limit.lockedName")}</b><small>{t(L, "limit.lockedContact")}</small></span>
                        </Link>
                      </td>
                      {f.imp ? <><td className="c-sites q-muted">-</td><td className="c-act q-muted">-</td><td className="c-fld q-muted">-</td><td className="c-src q-muted">-</td></> : <>
                      <td className="c-tags q-muted">-</td>
                      <td className="c-sites"><span className="q-favs">{r.sites.map((s) => siteOf.get(s)).filter(Boolean).map((s) => <span key={s!.id} title={s!.name}><SiteIcon src={s!.favicon} name={s!.name} /></span>)}</span></td>
                      <td className="c-act" />
                      <td className="q-num c-seen q-muted" data-l={t(L, "console.contacts.seenShort")}>-</td>
                      <td className="q-num c-first">{fmtShort(r.firstSeen, L)}</td>
                      <td className="q-muted c-src">-</td>
                      {columns.map((d) => <td key={d.id} className="c-fld q-muted">-</td>)}
                      </>}
                    </tr>
                  );
                  const sub = r.identities.find((i) => i.kind === "email")?.display ?? r.identities[0]?.display;
                  // 최근 활동: 고객별로 가장 최근 하나(문의, 설문, 링크, 발송). 휴대폰은 행 둘째 줄, 넓은 화면은 최근 활동 열
                  const act = acts.get(r.id);
                  return (
                    <tr key={r.id}>
                      {canTag && <td className="sel"><input type="checkbox" data-sel={r.id} aria-label={t(L, "console.contacts.bulk.selectRow", { name: r.label })} /></td>}
                      <td className="c-who">
                        <Link prefetch={false} href={`/console/${ws}/contacts/${r.id}`} className="q-who">
                          <Avatar who={r} label={r.label} />
                          <span className="q-who-t"><b><ContactLink bare ws={ws} id={r.id} locale={L}>{r.label}</ContactLink></b>{sub && sub !== r.label && <small>{sub}</small>}{r.draft && <small><span className="q-tag q-draft">{t(L, "console.contacts.draft.badge")}</span> {t(L, "console.contacts.draft.noContact")}</small>}</span>
                        </Link>
                      </td>
                      {f.imp ? <>
                        <td className="c-sites">{r.sites.map((s) => siteOf.get(s)?.name).filter(Boolean).join(", ") || "-"}</td>
                        <td className="c-act">{adText(r.id)}</td>
                        <td className="c-seen q-num" data-l={t(L, "import.place.terms")}>{termsText(r.id)}</td>
                        <td className="c-src q-muted">{t(L, r.source === "channeltalk" ? "console.common.channelTalk" : r.source === "import" ? "console.common.import" : "console.common.widget")}</td>
                      </> : <>
                      <td className="c-tags">{r.tags.length ? <span className="q-tags">{r.tags.map((x) => <span key={x.id} className={`q-tag ${x.color}`}>{x.name}</span>)}</span> : <span className="q-none">{t(L, "common.none")}</span>}</td>
                      <td className="c-sites"><span className="q-favs">{r.sites.map((s) => siteOf.get(s)).filter(Boolean).map((s) => <span key={s!.id} title={s!.name}><SiteIcon src={s!.favicon} name={s!.name} /></span>)}</span></td>
                      <td className="c-act">{act && <span className="q-lact"><span className={`q-svb ${act.svc}`}>{t(L, `console.listFilter.svc.${act.svc}`)}</span><span className="q-lact-t">{act.text}</span><small>{fmtShort(act.at, L)}</small></span>}</td>
                      <td className="q-num c-seen" data-l={t(L, "console.contacts.seenShort")}>{r.last_seen_at ? fmtShort(r.last_seen_at, L) : <span className="q-none">{t(L, "common.none")}</span>}</td>
                      <td className="q-num c-first">{fmtShort(r.firstSeen, L)}</td>
                      <td className="q-muted c-src">{t(L, r.source === "channeltalk" ? "console.common.channelTalk" : r.source === "import" ? "console.common.import" : "console.common.widget")}</td>
                      {columns.map((d) => <td key={d.id} className="c-fld">{r.fields?.[d.id] ?? <span className="q-none">{t(L, "common.none")}</span>}</td>)}
                      </>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {matched > PER_PAGE && (
            <nav className="q-active" aria-label={t(L, "console.contacts.pager")}>
              {pageNo > 1 && <Link prefetch={false} className="q-btn outline" href={href({ page: String(pageNo - 1) })}>{t(L, "console.contacts.prevPage")}</Link>}
              <span className="q-muted q-num">{pageNo} / {Math.ceil(matched / PER_PAGE)}</span>
              {pageNo * PER_PAGE < matched && <Link prefetch={false} className="q-btn outline" href={href({ page: String(pageNo + 1) })}>{t(L, "console.contacts.nextPage")}</Link>}
            </nav>
          )}
        </div>
        </BulkTags>
      </section>
      {one(sp.lock) && <PartnerDialog locale={L} kind="contacts" n={await lockedCount(ctx.workspace.id)} note="contacts" closeHref={href({})} />}
    </div>
    </ContactsImportHost>
  );
}
