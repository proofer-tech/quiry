import Link from "next/link";
import { fmtPhone } from "@/lib/identity";
import { redirect } from "next/navigation";
import { t, tn } from "@/lib/i18n";
import { consoleCtx, namedTitle } from "@/lib/console-title";
import type { Metadata } from "next";
import { cache } from "react";
import { contactDetail as contactDetailRaw, membersOf, mergeCandidates } from "@/lib/console-data";
import { ACT_GROUP, NOTIFY_VIA, contactNotify, contactOverview, fmtDuration, type Activity, type ConvCard } from "@/lib/crm-data";
import { filterActivity, filterCards, matchCount, parseTab, tabActive } from "@/lib/contact-filter";
import ListFilterBar, { type Group } from "@/components/console/ListFilterBar";
import { db } from "@/lib/db";
import { logProcessing } from "@/lib/processing-log";
import { contactTagFields, listFieldDefs, listTags } from "@/lib/contact-tags";
import ContactTags from "@/components/console/ContactTags";
import ContactSendPrefs from "@/components/console/ContactSendPrefs";
import { contactSendPrefs, type SendPrefs } from "@/lib/send-data";
import { servicesOn } from "@/lib/services-on";
import { ContactInfo, ContactMemo, MemoButton } from "@/components/console/ContactEditor";
import MergeButton from "@/components/console/MergeButton";
import ConfirmDialog from "@/components/console/ConfirmDialog";
import { deleteContact } from "../actions";
import { deviceLabel, fmtFull, fmtShort, initial } from "@/components/console/fmt";
import ContactLink from "@/components/console/ContactLink";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import SiteIcon from "@/components/console/SiteIcon";
import LinkCard from "@/components/link/LinkCard";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { open: "console.common.status.open", snoozed: "console.common.status.snoozed", closed: "console.common.status.closed" };
const TABS = [["overview", "console.contactDetail.tab.overview"], ["convs", "console.common.conversations"], ["activity", "console.contactDetail.tab.activity"]] as const;
const ACT_ICON: Record<Activity["kind"], React.ComponentProps<typeof Icon>["name"]> = {
  start: "message", reply: "message", notice: "mail", status: "check", assign: "user", identity: "user", merge: "user", edit: "pencil", tag: "pencil", field: "pencil", link: "chain",
};
const watching = (d: { panel_open: boolean; last_active_at: string | null }) => d.panel_open && !!d.last_active_at && Date.now() - Date.parse(d.last_active_at) < 45_000;

// 고객 상세: 왼쪽 프로필과 고객 정보, 오른쪽 개요/문의/활동
const contactDetail = cache(contactDetailRaw);

// 제목: '고객: {고객 이름}'
export async function generateMetadata({ params }: { params: Promise<{ ws: string; id: string }> }): Promise<Metadata> {
  const { ws, id } = await params;
  return namedTitle(ws, `/console/${ws}/contacts/${id}`, "console.contacts.title", async (ctx) => {
    if (!ctx.can("contact.read")) return null;
    const c = await contactDetail(ctx, id);
    return c && c !== "locked" ? c.label : null;
  });
}

export default async function ContactPage({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { ws, id } = await params;
  const spAll = await searchParams;
  const { tab: tabParam, e } = spAll;
  const tab = TABS.some(([k]) => k === tabParam) ? tabParam! : "overview";
  const ctx = await consoleCtx(ws, `/console/${ws}/contacts/${id}`);
  const L = ctx.locale;
  const st = (s: string) => (STATUS[s] ? t(L, STATUS[s]) : s);
  if (!ctx.can("contact.read")) return <div className="q-card q-shell"><div className="q-empty-page">{t(L, "console.contacts.noPermission")}</div></div>;
  const [m, contact, cands, members] = await Promise.all([
    db().from("contacts").select("merged_into").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle(),
    contactDetail(ctx, id), mergeCandidates(ctx, id), membersOf(ctx),
  ]);
  if (m.data?.merged_into) redirect(`/console/${ws}/contacts/${m.data.merged_into}`);
  // 잠긴 고객(Free 한도): 상세는 그리지 않고 고객 목록으로 보내며 Partner 안내 팝업을 띄운다
  if (contact === "locked") redirect(`/console/${ws}/contacts?lock=1`);
  if (!contact) return <div className="q-card q-shell"><div className="q-empty-page">{t(L, "console.contactDetail.notFound")}</div></div>;
  await logProcessing(ctx, "contact.view", { type: "contact", id });
  const nameOf = (aid: string | null) => { if (!aid) return null; const x = members.find((y) => y.id === aid); return x?.name ?? x?.email ?? t(L, "console.common.memberFallback"); };
  const [ov, xt, allTags, defs] = await Promise.all([contactOverview(ctx, id, nameOf), contactTagFields(ctx.workspace.id, id), listTags(ctx.workspace.id), listFieldDefs(ctx.workspace.id)]);
  const fields = defs.map((d) => ({ id: d.id, name: d.name, kind: d.kind, options: d.options, value: xt.values[d.id] ?? "" }));
  const base = `/console/${ws}/contacts/${id}`;
  const inboxHref = (c: ConvCard | { id: string; status: string }) => `/console/${ws}/inbox?f=all&s=${c.status}&c=${c.id}`;
  const open = ov.cards.find((c) => c.status === "open");
  const live = contact.devices.some(watching);
  const canPiiEdit = ctx.can("contact.edit") && ctx.can("contact.pii.read");
  const email = contact.identities.filter((i) => i.kind === "email");
  const phone = contact.identities.filter((i) => i.kind !== "email");

  const shortDate = (iso: string, l: typeof L) => { const d = new Date(iso); return l === "ko" ? `${d.getMonth() + 1}. ${d.getDate()}` : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
  const OkMark = ({ id, label, tip }: { id: string; label: string; tip: string }) => (
    <span className="q-ok-mark" role="img" tabIndex={0} aria-label={label} aria-describedby={id}><span className="q-tip" role="tooltip" id={id}>{tip}</span><Icon name="check" /></span>
  );
  const Ident = ({ list }: { list: typeof contact.identities }) => list.length ? (
    <>{list.map((i, n) => <span key={n} className="q-ident">{i.display}{i.verified_at && <OkMark id={`okm-${n}`} label={t(L, "console.common.verified")} tip={i.verified_at ? t(L, "console.contactDetail.verifiedTip", { date: shortDate(i.verified_at, L) }) : t(L, "console.contactDetail.verifiedTipNoDate")} />}</span>)}</>
  ) : <span className="q-none">{t(L, "common.none")}</span>;
  const Row = ({ icon, label, children }: { icon: React.ComponentProps<typeof Icon>["name"]; label: string; children: React.ReactNode }) => (
    <div className="q-ckv"><span className="ic" aria-hidden="true"><Icon name={icon} /></span><dt>{label}</dt><dd>{children}</dd></div>
  );
  const Mark = ({ text, q }: { text: string; q: string }) => {
    const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
    return i < 0 ? <>{text}</> : <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
  };
  const ConvList = ({ items, q = "", empty }: { items: ConvCard[]; q?: string; empty?: string }) => items.length === 0 ? <p className="q-empty">{empty ?? t(L, "console.common.noConversations")}</p> : (
    <div className="q-clist">
      {items.map((c) => (
        <Link key={c.id} href={inboxHref(c)} className="q-citem">
          <span className={`q-cst${c.status === "open" ? " on" : ""}`} aria-label={st(c.status)} />
          <span className="q-cm">
            <span className="q-ct"><b><Mark text={c.title} q={q} /></b><time dateTime={c.at} title={fmtFull(c.at, L)}>{fmtShort(c.at, L)}</time></span>
            {c.preview && <span className="q-cp">{c.previewMine ? <>{t(L, "console.contactDetail.previewMember", { preview: "" })}<Mark text={c.preview} q={q} /></> : <Mark text={c.preview} q={q} />}</span>}
            <span className="q-cf">
              {c.site && <span className="q-site"><SiteIcon src={c.site.favicon} name={c.site.name} />{c.site.name}</span>}
              <span>{st(c.status)} · {c.assignee ?? t(L, "console.common.unassigned")}</span>
              <span>{tn(L, "console.contactDetail.messageCount", c.messages)}{q && matchCount(c, q) > 0 ? ` · ${t(L, "console.listFilter.matches", { n: String(matchCount(c, q)) })}` : ""}</span>
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
  const Feed = ({ items, empty }: { items: Activity[]; empty?: string }) => items.length === 0 ? <p className="q-empty">{empty ?? t(L, "console.contactDetail.noActivity")}</p> : (
    <ol className="q-feed">
      {items.map((a, i) => (
        <li key={i} className={`q-ev ${a.kind}`}>
          <span className="dot" aria-hidden="true"><Icon name={ACT_ICON[a.kind]} /></span>
          {a.link?.card
            ? <div><p>{a.text}{a.sub && <em> {a.sub}</em>}</p><LinkCard card={a.link.card} locale={L} /></div>
            : <p>{a.text}{a.sub && <em> {a.sub}</em>}</p>}
          <time dateTime={a.at} title={fmtFull(a.at, L)}>{fmtShort(a.at, L)}</time>
        </li>
      ))}
    </ol>
  );

  const tf = parseTab(spAll);
  const nm = (id: string) => nameOf(id) ?? t(L, "console.common.memberFallback");
  const siteOpts = (used: { id: string; name: string }[], n: (id: string) => number) => [...new Map(used.map((x) => [x.id, x])).values()].map((x) => ({ value: x.id, label: x.name, n: n(x.id) }));
  const Results = ({ total, n, act }: { total: number; n: number; act?: boolean }) => <div className="q-lfres"><span>{t(L, act ? "console.listFilter.resultAct" : "console.listFilter.resultConv", { total: String(total), n: String(n) })}</span>{tabActive(tf) && <Link href={`${base}?tab=${tab}`} className="q-link">{t(L, "console.listFilter.clear")}</Link>}</div>;
  const ConvTab = () => {
    const shown = filterCards(ov.cards, tf, ctx.account.id);
    const sit = ov.cards.flatMap((c) => (c.site ? [c.site] : []));
    const asg = [...new Set(ov.cards.flatMap((c) => (c.assigneeId ? [c.assigneeId] : [])))];
    const groups: Group[] = [
      { key: "st", label: t(L, "console.listFilter.status"), seg: true, options: (["open", "snoozed", "closed"] as const).map((v) => ({ value: v, label: st(v), n: filterCards(ov.cards, { ...tf, st: [v] }, ctx.account.id, "st").length })) },
      ...(sit.length > 1 ? [{ key: "site", label: t(L, "console.listFilter.site"), options: siteOpts(sit, (id) => filterCards(ov.cards, { ...tf, site: id }, ctx.account.id, "site").length) }] : []),
      { key: "as", label: t(L, "console.listFilter.assignee"), find: t(L, "console.listFilter.findMember"), caption: t(L, "console.listFilter.assigneeCap"),
        head: [{ value: "me", label: t(L, "console.listFilter.me") }, { value: "none", label: t(L, "console.listFilter.none"), n: filterCards(ov.cards, { ...tf, as: "none" }, ctx.account.id, "as").length }],
        options: asg.map((id) => ({ value: id, label: nm(id), n: filterCards(ov.cards, { ...tf, as: id }, ctx.account.id, "as").length })) },
      { key: "p", label: t(L, "console.listFilter.period"), options: (["7", "30", "90"] as const).map((v) => ({ value: v, label: t(L, `console.listFilter.p${v}`), n: filterCards(ov.cards, { ...tf, p: v }, ctx.account.id, "p").length })) },
    ];
    return <>
      <ListFilterBar locale={L} tab="convs" params={{ q: tf.q, st: tf.st.join(), site: tf.site, as: tf.as, p: tf.p }} searchLabel={t(L, "console.listFilter.convSearch")} placeholder={t(L, "console.listFilter.convPlaceholder")} groups={groups} />
      <Results total={ov.cards.length} n={shown.length} />
      <ConvList items={shown} q={tf.q} empty={tabActive(tf) ? t(L, "console.listFilter.emptyConv") : undefined} />
    </>;
  };
  const ActTab = () => {
    const shown = filterActivity(ov.activity, tf);
    const sit = ov.activity.flatMap((a) => { const x = a.siteId ? ov.sites.find((y) => y.id === a.siteId) : null; return x ? [x] : []; });
    const whoIds = [...new Set(ov.activity.flatMap((a) => (a.who && a.who !== "contact" && a.who !== "auto" ? [a.who] : [])))];
    const whoN = (v: string) => filterActivity(ov.activity, { ...tf, who: v }, "who").length;
    const KINDS = ["conv", "assign", "contact", "notice", "memo", "tag", "link"] as const;
    const groups: Group[] = [
      { key: "k", label: t(L, "console.listFilter.kind"), multi: true, wide: true, options: KINDS.map((v) => ({ value: v, label: t(L, v === "link" ? "link.card.kind" : `console.listFilter.k.${v}`), n: ov.activity.filter((a) => ACT_GROUP[a.kind] === v && filterActivity([a], tf, "k").length).length })) },
      { key: "who", label: t(L, "console.listFilter.who"), find: t(L, "console.listFilter.findMember"), head: [{ value: "contact", label: t(L, "console.listFilter.contact"), n: whoN("contact") }, { value: "auto", label: t(L, "console.listFilter.auto"), n: whoN("auto") }], options: whoIds.map((id) => ({ value: id, label: nm(id), n: whoN(id) })) },
      ...(sit.length > 0 ? [{ key: "site", label: t(L, "console.listFilter.site"), options: siteOpts(sit, (id) => filterActivity(ov.activity, { ...tf, site: id }, "site").length) }] : []),
      { key: "p", label: t(L, "console.listFilter.period"), options: (["7", "30", "90"] as const).map((v) => ({ value: v, label: t(L, `console.listFilter.p${v}`), n: filterActivity(ov.activity, { ...tf, p: v }, "p").length })) },
    ];
    return <>
      <ListFilterBar locale={L} tab="activity" params={{ q: tf.q, k: tf.k.join(), who: tf.who, site: tf.site, p: tf.p }} searchLabel={t(L, "console.listFilter.actSearch")} placeholder={t(L, "console.listFilter.actPlaceholder")} groups={groups} />
      <Results act total={ov.activity.length} n={shown.length} />
      <Feed items={shown} empty={tabActive(tf) ? t(L, "console.listFilter.emptyAct") : undefined} />
    </>;
  };

  const nt = await contactNotify(ctx, contact.id);
  // 센드를 켠 워크스페이스에만: 발송 메일·문자 받기(문의 답변 알림과 별개의 값)
  const sp = servicesOn(ctx.workspace.settings).send ? await contactSendPrefs(ctx.workspace.id, contact.id) : null;
  return (
    <div className="q-card q-shell q-cdetail">
      <header className="q-cd-top">
        <Link href={`/console/${ws}/contacts`} className="q-btn ghost icon" aria-label={t(L, "console.contactDetail.back")}><Icon name="chevronLeft" /></Link>
        <Link href={`/console/${ws}/contacts`} className="q-muted">{t(L, "console.contacts.title")}</Link><span className="q-muted" aria-hidden="true">/</span>
        <h1>{contact.label}</h1>
        {live && <span className="q-chip success dot">{t(L, "console.common.viewing")}</span>}
        <span className="end">
          {ctx.can("contact.edit") && <MemoButton locale={L} />}
          {ctx.can("contact.delete") && <ConfirmDialog locale={L} trigger={t(L, "console.contactDetail.delete")} title={t(L, "console.contactDetail.deleteTitle")} body={t(L, "console.contactDetail.deleteBody")} confirm={t(L, "common.delete")} action={deleteContact.bind(null, ws, id)} />}
          {open && <Link href={inboxHref(open)} className="q-btn">{t(L, "console.contactDetail.openActive")}</Link>}
        </span>
      </header>

      {e === "delete" && <p className="q-flash err" role="alert">{t(L, "console.contactDetail.deleteFailed")}</p>}
      <div className="q-cd-body">
        <aside className="q-cd-side" aria-label={t(L, "console.common.customerDetails")}>
          <div className="q-cd-prof">
            <Avatar who={contact} label={contact.label} size="" />
            <div className="pt">
            <div><strong>{contact.label}</strong><small>{tn(L, "console.contactDetail.profileSummary", ov.kpi.total, { date: fmtShort(ov.firstSeen(contact.created_at), L) })}</small></div>
            <div className="q-chips">{contact.source === "channeltalk" && <span className="q-chip brand">{t(L, "console.common.channelTalk")}</span>}{ov.sites.slice(0, ov.sites.length > 3 ? 2 : 3).map((s) => <span key={s.id} className="q-chip brand q-chip-site"><SiteIcon src={s.favicon} name={s.name} /><span>{s.name}</span></span>)}{ov.sites.length > 3 && <span className="q-chip brand" title={ov.sites.slice(2).map((s) => s.name).join(", ")}>+{ov.sites.length - 2}</span>}{contact.external_id && <span className="q-chip">{t(L, "console.contactDetail.registeredUser")}</span>}</div>
            </div>
          </div>

          <ContactTags ws={ws} contactId={contact.id} locale={L} canEdit={ctx.can("contact.edit")} tags={xt.tags} all={allTags} />

          <ContactInfo ws={ws} contactId={contact.id} variant="page" locale={L} canEdit={ctx.can("contact.edit")} fields={fields} name={contact.name} userId={contact.external_id}
            email={canPiiEdit ? { value: email[0]?.value ?? "", verified: !!email[0]?.verified_at } : undefined}
            phone={canPiiEdit ? { value: phone[0]?.value ?? "", verified: !!phone[0]?.verified_at } : undefined}
            viewName={contact.name ?? <span className="q-none">{t(L, "common.none")}</span>} viewEmail={<Ident list={email} />} viewPhone={<Ident list={phone} />}
            rest={<>
              <Row icon="clock" label={t(L, "console.common.lastSeen")}>{contact.last_seen_at ? fmtShort(contact.last_seen_at, L) : <span className="q-none">{t(L, "common.none")}</span>}</Row>
              <Row icon="globe" label={t(L, "console.common.sites")}>{ov.sites.length ? ov.sites.map((s) => <span key={s.id} className="q-site"><SiteIcon src={s.favicon} name={s.name} />{s.name}</span>) : <span className="q-none">{t(L, "common.none")}</span>}</Row>
              <Row icon="file" label={t(L, "console.contactDetail.firstPage")}>{ov.firstLink
                ? <span title={t(L, "link.card.firstTip", { date: fmtFull(ov.firstLink.at, L), name: ov.firstLink.name, dest: ov.firstLink.dest })}>{ov.firstPage ?? ov.firstLink.dest} <span className="qlk-name">· {ov.firstLink.name}</span></span>
                : <span title={ov.firstPage ?? undefined}>{ov.firstPage ?? <span className="q-none">{t(L, "common.none")}</span>}</span>}</Row>
            </>} />
          {!ctx.can("contact.pii.read") && contact.identities.length > 0 && <p className="q-muted">{t(L, "console.contactDetail.piiHidden")}</p>}

          {/* 문의 답변 알림: 고객이 끈 채널, 끈 경로, 범위, 날짜를 늘 보여 준다. 멤버가 대신 켜고 끄는 것은 정하지 않아 읽기만 한다(시안 ContactDetailNotify) */}
          <section className="q-cd-notify">
            <h2 className="q-cd-h">{t(L, "console.contactDetail.notify.title")}</h2>
            {([["email", nt.email], ["sms", nt.sms]] as const).map(([k, v]) => v && (
              <div key={k} className={`q-cd-nrow${v.on ? "" : " no"}`}>
                <span className="tx">
                  <b>{t(L, `console.contactDetail.notify.${k}${v.on ? "On" : "Off"}`)}</b>
                  <small>{v.on ? t(L, `console.contactDetail.notify.${k}OnHelp`) : t(L, "console.contactDetail.notify.offAll", { date: v.at ? fmtShort(v.at, L) : "", via: t(L, NOTIFY_VIA[v.via ?? "widget"] ?? NOTIFY_VIA.widget) }).trim()}</small>
                </span>
                <span className={`q-chip dot ${v.on ? "success" : "danger"}`}>{t(L, v.on ? "console.contactDetail.notify.chipOn" : "console.contactDetail.notify.chipOff")}</span>
              </div>
            ))}
            {nt.convs.map((c) => (
              <div key={c.id} className="q-cd-nrow no">
                <span className="tx">
                  <b>{c.title ?? t(L, "console.contactDetail.notify.noTitle")}</b>
                  <small>{t(L, "console.contactDetail.notify.offConv", { date: fmtShort(c.at, L), via: t(L, NOTIFY_VIA[c.via] ?? NOTIFY_VIA.widget), title: "" }).replace(/ · $/, "")}</small>
                </span>
              </div>
            ))}
            <p className="q-muted">{t(L, "console.contactDetail.notify.note")}</p>
          </section>

          {sp && (() => {
            const SV: Record<string, string> = { link: "send.via.link", inbox: "send.via.inbox", console: "send.via.console", api: "send.via.api", widget: "send.via.widget", ars: "send.via.ars" };
            const row = (r: SendPrefs["mail"]) => ({ on: !r.off, date: r.at ? fmtShort(r.at, L) : "", via: r.off ? t(L, SV[r.via ?? "console"] ?? SV.console) : "" });
            const T = Object.fromEntries(["title", "mailOn", "mailOff", "mailOnHelp", "mailSwitch", "smsOn", "smsOff", "smsOnHelp", "smsSwitch", "error", "note"].map((k) => [k, t(L, `send.contact.${k}`)]));
            T["via.console"] = t(L, SV.console);
            return <ContactSendPrefs ws={ws} contactId={contact.id} mail={row(sp.mail)} sms={row(sp.sms)} canEdit={ctx.can("contact.edit")} T={T} />;
          })()}

          <ContactMemo ws={ws} contactId={contact.id} memo={contact.memo} canEdit={ctx.can("contact.edit")} locale={L} variant="page" />

          <section>
            <h2 className="q-cd-h">{contact.devices.length ? tn(L, "console.contactDetail.devicesCount", contact.devices.length) : t(L, "console.contactDetail.devicesCount", { count: "" })}</h2>
            {contact.devices.length === 0 ? <p className="q-none">{t(L, "common.none")}</p> : contact.devices.map((d) => (
              <div key={d.id} className="q-cd-dev"><span>{deviceLabel(d.user_agent, L)}</span>{watching(d) ? <span className="q-chip success dot">{t(L, "console.common.viewing")}</span> : <span className="q-muted q-num">{fmtShort(d.last_active_at, L)}</span>}</div>
            ))}
          </section>
        </aside>

        <section className="q-cd-main" aria-label={t(L, "console.common.customerHistory")}>
          <nav className="q-tabs q-cd-tabs" aria-label={t(L, "console.contactDetail.views")}>
            {TABS.map(([k, l]) => (
              <Link key={k} href={k === "overview" ? base : `${base}?tab=${k}`} className="q-tab" aria-current={tab === k ? "page" : undefined}>
                {t(L, l)}{k === "convs" && <span className="q-muted q-num">{ov.kpi.total}</span>}
              </Link>
            ))}
          </nav>
          <div className="q-cd-pane">
            {tab === "overview" && <>
              {cands.length > 0 && (
                <div className="q-cd-dup" role="note">
                  <b>{tn(L, "console.contactDetail.dupTitle", cands.length)}</b>
                  {cands.map((c) => (
                    <div key={c.contact_id} className="q-cd-duprow">
                      <ContactLink ws={ws} id={c.contact_id} locale={L}>{c.name ?? c.value}</ContactLink>
                      <span className="q-muted">{t(L, c.kind === "email" ? "console.contactDetail.dupSameEmail" : "console.contactDetail.dupSameMobile", { value: c.kind === "phone" ? fmtPhone(c.value) : c.value })}</span>
                      {ctx.can("contact.merge") ? <MergeButton ws={ws} from={c.contact_id} into={contact.id} locale={L} /> : null}
                    </div>
                  ))}
                  {ctx.can("contact.merge") && <span className="q-muted">{t(L, "console.contactDetail.mergeWarning")}</span>}
                </div>
              )}

              <div className="q-kpis">
                <div className="q-kpi"><small>{t(L, "console.common.conversations")}</small><b>{tn(L, "console.contactDetail.kpi.count", ov.kpi.total)}</b><span>{t(L, "console.contactDetail.kpi.openClosed", { open: ov.kpi.open, closed: ov.kpi.closed })}</span></div>
                <div className="q-kpi"><small>{t(L, "console.contactDetail.kpi.avgFirstReply")}</small><b>{ov.kpi.firstReplyMs !== null ? fmtDuration(ov.kpi.firstReplyMs, L) : t(L, "common.none")}</b><span>{ov.kpi.replied ? tn(L, "console.contactDetail.kpi.replied", ov.kpi.replied) : t(L, "console.contactDetail.kpi.noReplies")}</span></div>
                <div className="q-kpi"><small>{t(L, "console.common.lastConversation")}</small><b>{ov.kpi.lastConv ? fmtShort(ov.kpi.lastConv.at, L) : t(L, "common.none")}</b><span>{ov.kpi.lastConv?.site?.name ?? " "}</span></div>
                <div className="q-kpi"><small>{t(L, "console.contactDetail.kpi.mailNotices")}</small><b>{tn(L, "console.contactDetail.kpi.noticeCount", ov.kpi.notices)}</b><span>{ov.kpi.lastNotice ? t(L, "console.contactDetail.kpi.lastNotice", { date: fmtShort(ov.kpi.lastNotice, L) }) : " "}</span></div>
              </div>

              <div className="q-cd-two">
                <div>
                  <div className="q-cd-h2">{t(L, "console.common.conversations")}<Link href={`${base}?tab=convs`} className="q-link">{tn(L, "console.contactDetail.viewAllConversations", ov.cards.length)}</Link></div>
                  <ConvList items={ov.cards.slice(0, 5)} />
                </div>
                <div>
                  <div className="q-cd-h2">{t(L, "console.contactDetail.recentActivity")}<Link href={`${base}?tab=activity`} className="q-link">{t(L, "console.contactDetail.allActivity")}</Link></div>
                  <Feed items={ov.activity.slice(0, 6)} />
                </div>
              </div>
            </>}
            {tab === "convs" && <ConvTab />}
            {tab === "activity" && <ActTab />}
          </div>
        </section>
      </div>
    </div>
  );
}
