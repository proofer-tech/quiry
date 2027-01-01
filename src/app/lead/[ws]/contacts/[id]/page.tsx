import { consentDue, type Due } from "@/lib/consent-due";
import { dueOn } from "@/lib/consent-reconfirm";
import { AD_KEYS } from "@/lib/consent-items-keys";
import Link from "next/link";
import { baseUrl } from "@/lib/base-url";
import { fmtPhone } from "@/lib/identity";
import { redirect } from "next/navigation";
import { t, tn } from "@/lib/i18n";
import { consoleCtx, namedTitle } from "@/lib/console-title";
import type { Metadata } from "next";
import { cache } from "react";
import { contactDetail as contactDetailRaw, membersOf, mergeCandidates } from "@/lib/console-data";
import { ACT_GROUP, ACT_SVCS, NOTIFY_VIA, contactNotify, contactOverview, fmtDuration, type Activity, type ConvCard } from "@/lib/crm-data";
import { filterActivity, filterCards, matchCount, parseTab, tabActive } from "@/lib/contact-filter";
import ListFilterBar, { type Group } from "@/components/console/ListFilterBar";
import { db } from "@/lib/db";
import { logProcessing, logConsentView } from "@/lib/processing-log";
import { contactActivity, contactTagFields, listFieldDefs, listTags } from "@/lib/lead";
import ContactTags from "@/components/console/ContactTags";
import ContactSendPrefs from "@/components/console/ContactSendPrefs";
import { contactConsent, consentEvidenceText, consentTimeline, isLiveEvent } from "@/lib/contact-consent";
import { termBaseUrl } from "@/lib/base-url";
import ConsentManual from "@/components/console/ConsentManual";
import { contactSendPrefs, type SendPrefs } from "@/lib/send-data";
import { servicesOn } from "@/lib/services-on";
import { ContactInfo, ContactMemo, MemoButton } from "@/components/console/ContactEditor";
import MergeButton from "@/components/console/MergeButton";
import ConfirmDialog from "@/components/console/ConfirmDialog";
import { deleteContact } from "../../actions";
import { deviceLabel, fmtFull, fmtShort, initial } from "@/components/console/fmt";
import ContactLink from "@/components/console/ContactLink";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import SiteIcon from "@/components/console/SiteIcon";
import LinkCard from "@/components/link/LinkCard";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { open: "console.common.status.open", snoozed: "console.common.status.snoozed", closed: "console.common.status.closed" };
const TABS = [["overview", "console.contactDetail.tab.overview"], ["activity", "console.contactDetail.tab.activity"], ["consent", "console.consent.tab"]] as const;
const ACT_ICON: Record<Activity["kind"], React.ComponentProps<typeof Icon>["name"]> = {
  start: "message", reply: "message", notice: "mail", status: "check", assign: "user", identity: "user", merge: "user", edit: "pencil", tag: "pencil", field: "pencil", link: "chain", form: "file",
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
  const ctx = await consoleCtx(ws, `/console/${ws}/contacts/${id}`);
  const sendOn = !!servicesOn(ctx.workspace.settings).send;
  const tabs = TABS.filter(([k]) => k !== "consent" || (sendOn && ctx.can("term.read")));
  const tab = tabs.some(([k]) => k === tabParam) ? tabParam! : "overview";
  const L = ctx.locale;
  const st = (s: string) => (STATUS[s] ? t(L, STATUS[s]) : s);
  if (!ctx.can("contact.read")) return <div className="q-card q-shell"><div className="q-empty-page">{t(L, "console.contacts.noPermission")}</div></div>;
  const [m, contact, cands, members] = await Promise.all([
    db().from("contacts").select("merged_into").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle(),
    contactDetail(ctx, id), mergeCandidates(ctx, id), membersOf(ctx),
  ]);
  if (m.data?.merged_into) redirect(`/console/${ws}/contacts/${m.data.merged_into}`);
  // 잠긴 고객(Free 한도): 상세는 그리지 않고 고객 목록으로 보내며 Business 안내 팝업을 띄운다
  if (contact === "locked") redirect(`/console/${ws}?lock=1`);
  if (!contact) return <div className="q-card q-shell"><div className="q-empty-page">{t(L, "console.contactDetail.notFound")}</div></div>;
  await logProcessing(ctx, "contact.view", { type: "contact", id });
  const nameOf = (aid: string | null) => { if (!aid) return null; const x = members.find((y) => y.id === aid); return x?.name ?? x?.email ?? t(L, "console.common.memberFallback"); };
  const [ov0, xt, allTags, defs] = await Promise.all([contactOverview(ctx, id, nameOf), contactTagFields(ctx.workspace.id, id), listTags(ctx.workspace.id), listFieldDefs(ctx.workspace.id)]);
  // 활동 한 줄: 문의, 설문 응답, 링크 유입, 받은 발송을 합친다(데이터 함수는 lead 모듈)
  const ov = { ...ov0, activity: await contactActivity(ctx.workspace.id, id, L, ov0.activity) };
  const fields = defs.map((d) => ({ id: d.id, name: d.name, kind: d.kind, options: d.options, value: xt.values[d.id] ?? "" }));
  const base = `/console/${ws}/contacts/${id}`;
  const inboxHref = (c: ConvCard | { id: string; status: string }) => `${baseUrl()}/console/${ws}/inbox?f=all&s=${c.status}&c=${c.id}`;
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
  const ActTab = () => {
    const shown = filterActivity(ov.activity, tf);
    const sit = ov.activity.flatMap((a) => { const x = a.siteId ? ov.sites.find((y) => y.id === a.siteId) : null; return x ? [x] : []; });
    const whoIds = [...new Set(ov.activity.flatMap((a) => (a.who && a.who !== "contact" && a.who !== "auto" ? [a.who] : [])))];
    const whoN = (v: string) => filterActivity(ov.activity, { ...tf, who: v }, "who").length;
    const KINDS = ["conv", "assign", "contact", "notice", "memo", "tag", "link"] as const;
    const svN = (v: string) => filterActivity(ov.activity, { ...tf, sv: [v] }, "sv").length;
    const groups: Group[] = [
      { key: "sv", label: t(L, "console.listFilter.svc"), multi: true, options: ACT_SVCS.map((v) => ({ value: v, label: t(L, `console.listFilter.svc.${v}`), n: svN(v) })) },
      { key: "k", label: t(L, "console.listFilter.kind"), multi: true, wide: true, options: KINDS.map((v) => ({ value: v, label: t(L, v === "link" ? "link.card.kind" : `console.listFilter.k.${v}`), n: ov.activity.filter((a) => ACT_GROUP[a.kind] === v && filterActivity([a], tf, "k").length).length })) },
      { key: "who", label: t(L, "console.listFilter.who"), find: t(L, "console.listFilter.findMember"), head: [{ value: "contact", label: t(L, "console.listFilter.contact"), n: whoN("contact") }, { value: "auto", label: t(L, "console.listFilter.auto"), n: whoN("auto") }], options: whoIds.map((id) => ({ value: id, label: nm(id), n: whoN(id) })) },
      ...(sit.length > 0 ? [{ key: "site", label: t(L, "console.listFilter.site"), options: siteOpts(sit, (id) => filterActivity(ov.activity, { ...tf, site: id }, "site").length) }] : []),
      { key: "p", label: t(L, "console.listFilter.period"), options: (["7", "30", "90"] as const).map((v) => ({ value: v, label: t(L, `console.listFilter.p${v}`), n: filterActivity(ov.activity, { ...tf, p: v }, "p").length })) },
    ];
    return <>
      <ListFilterBar locale={L} tab="activity" params={{ q: tf.q, sv: tf.sv.join(), k: tf.k.join(), who: tf.who, site: tf.site, p: tf.p }} searchLabel={t(L, "console.listFilter.actSearch")} placeholder={t(L, "console.listFilter.actPlaceholder")} groups={groups} />
      <Results act total={ov.activity.length} n={shown.length} />
      <Feed items={shown} empty={tabActive(tf) ? t(L, "console.listFilter.emptyAct") : undefined} />
    </>;
  };

  const cs = tab === "consent" ? await contactConsent(ctx.workspace.id, contact.id) : null;
  if (cs) await logConsentView(ctx, contact.id);
  const pending = cs ? await consentDue(ctx.workspace.id, cs.items.map((i) => i.id), { contactId: contact.id }) : new Map<string, Due>();
  const ConsentTab = () => {
    if (!cs) return null;
    const C = (k: string, v?: Record<string, string>) => t(L, `console.consent.${k}`, v);
    // 항목은 사이트마다 따로 있다: (사이트, 템플릿 키)로 찾는다
    const byKey = (sid: string, k: string) => cs.items.find((i) => i.widget_id === sid && i.template_key === k);
    const stOf = (sid: string, k: string) => { const it = byKey(sid, k); return it ? cs.status.get(it.id) : undefined; };
    const chip = (on: boolean | undefined, due?: boolean) => due && on ? <span className="q-chip dot danger">{C("reconfirm")}</span> : <span className={`q-chip dot ${on ? "success" : "danger"}`}>{C(on ? "on" : "off")}</span>;
    // 재확인은 지금 동의한 날 기준 2년마다다. 안내가 안 나간 기한은 pending 이 알려 준다
    const dueOf = (itemId?: string) => pending.get(`${contact.id}:${itemId}`)?.reconfirm;
    const dayOf = (ymd: string) => fmtShort(`${ymd}T00:00:00+09:00`, L);
    const dateOf = (iso?: string) => (iso ? fmtShort(iso, L) : C("none"));
    const unsent = cs.items.filter((i) => pending.get(`${contact.id}:${i.id}`)?.result);
    // 사이트별로 묶는다: 고객이 속한 사이트 + 동의 기록이 있는 사이트(없으면 항목이 있는 모든 사이트)
    const withRec = new Set(cs.items.filter((i) => cs.status.has(i.id)).map((i) => i.widget_id));
    const known = new Set(ov.sites.map((s) => s.id));
    const extra = [...(withRec.size || known.size ? withRec : new Set(cs.items.map((i) => i.widget_id)))].filter((id) => !known.has(id)).map((id) => ({ id, name: cs.sites.get(id) ?? "", favicon: null as string | null }));
    const sites = [...ov.sites, ...extra];
    const others = cs.items.filter((i) => !AD_KEYS.includes(i.template_key ?? "")).sort((a, b) => a.site.localeCompare(b.site, "ko"));
    const src = (e: (typeof cs.events)[number]) => { const k = `console.consent.src.${e.source}`; try { return t(L, k); } catch { return e.source; } };
    const T = Object.fromEntries(["open", "item", "path", "pathPick", "path.phone", "path.paper", "path.event", "date", "evidence", "required", "evidencePh", "note", "cancel", "submit", "fail"].map((k) => [k, C(`m.${k}`)]));
    return <>
      <div className="q-cd-h2">{C("status")}<span className="end">
        <a href={`${base}/consent.csv`} className="q-btn outline xs" download><Icon name="download" />{C("download")}</a>
        {ctx.can("term.write") && cs.items.length > 0 && <ConsentManual ws={ws} contactId={contact.id} items={cs.items.map((i) => ({ id: i.id, name: i.site ? `${i.name} · ${i.site}` : i.name }))} T={T} />}
      </span></div>
      <div className="q-table-wrap"><table className="q-table">
        <thead><tr>{["site", "channel", "ad", "night", "first", "next"].map((k) => <th key={k}>{C(`col.${k}`)}</th>)}</tr></thead>
        <tbody>{sites.flatMap((s) => (["mail", "sms"] as const).map((ch) => { const ad = stOf(s.id, ch === "mail" ? "marketing_email" : "marketing_sms"); const it = byKey(s.id, ch === "mail" ? "marketing_email" : "marketing_sms"); const night = stOf(s.id, "night_ad")?.status === "granted"; const cur = it ? cs.status.get(it.id) : undefined; const p = dueOf(it?.id); const nx = p?.on ?? (cur?.status === "granted" ? dueOn(new Date(cur.at), new Date()) : null);
          const on = ad?.status === "granted"; const dash = <td className="q-none">{C("none")}</td>; // 동의가 없는 줄은 야간, 처음 동의, 다음 재확인이 '-' 로 흐리게 보인다(시안 LeadConsent)
          return <tr key={`${s.id}${ch}`}><td><b><span className="q-site"><SiteIcon src={s.favicon} name={s.name} />{s.name}</span></b></td><td>{C(`ch.${ch}`)}</td><td>{chip(on, !!p)}</td>{on ? <><td>{chip(night, !!dueOf(byKey(s.id, "night_ad")?.id))}</td><td className="num">{dateOf(it ? cs.first.get(it.id) : undefined)}</td><td className="num">{nx ? (p?.state === "overdue" ? C("passed", { date: dayOf(nx) }) : dayOf(nx)) : C("none")}</td></> : <>{dash}{dash}{dash}</>}</tr>; }))}</tbody>
      </table></div>
      {unsent.length > 0 && <p className="q-muted">{C("unsent", { items: unsent.map((i) => (i.site ? `${i.name} · ${i.site}` : i.name)).join(", "), date: dayOf(unsent.map((i) => pending.get(`${contact.id}:${i.id}`)!.result!.by).sort()[0]) })}</p>}
      <p className="q-muted">{C("adNote")}</p>
      <h2 className="q-cd-h2 mt">{C("others")}</h2>
      <div className="q-table-wrap"><table className="q-table">
        <thead><tr>{["item", "state", "version", "from"].map((k) => <th key={k}>{C(`col.${k}`)}</th>)}</tr></thead>
        <tbody>{others.map((it) => { const c = cs.status.get(it.id); const on = c?.status === "granted"; const v = c?.text_id ? cs.versions.get(c.text_id) : undefined; const last = cs.latest.get(it.id); const old = on && !!v && !!last && v !== last;
          const ev = cs.events.find((e) => e.item_id === it.id && e.kind === "granted" && isLiveEvent(e));
          return <tr key={it.id}><td><b>{it.name}</b>{it.site && <span className="q-muted"> · {it.site}</span>}</td><td><span className={`q-chip dot${on ? (old ? " memo" : " success") : ""}`}>{on ? (old ? C("stale") : C("on")) : C("off")}</span></td>
            <td className={on && v ? undefined : "q-none"}>{on && v ? (old ? C("staleOf", { version: v, latest: last! }) : `${v}${last === v ? ` (${C("latest")})` : ""}`) : C("none")}</td>
            <td className="q-none">{on && ev ? `${src(ev)} · ${fmtShort(ev.occurred_at, L)}` : C("none")}</td></tr>; })}</tbody>
      </table></div>
      <p className="q-muted">{C("othersNote", { link: "\u0000" }).split("\u0000").flatMap((x, i) => i ? [<a key="l" className="q-link" href={`${termBaseUrl()}/console/${ws}`}>{C("linkName")}</a>, x] : [x])}</p>
      <h2 className="q-cd-h2 mt">{C("history")}</h2>
      {cs.events.length + cs.notices.length === 0 ? <p className="q-empty">{C("noHistory")}</p> : (
        <div className="q-tl">{consentTimeline(cs).map((r) => { if (r.t === "notice") { const n = r.n;
          return <div key={`n${n.id}`} className="te">
            <b>{C(`notice.${n.kind}`, { item: n.item })}</b>
            <p>{fmtFull(n.at, L)} · {C("notice.to", { email: n.email })} · {C(`notice.st.${n.status}`)}</p>
          </div>; }
          const e = r.e, m = e.meta as { path?: string; evidence?: string; ip?: string; ua?: string; by?: string; via?: string; subject_ip?: string; date_column?: string };
          return <div key={e.id} className={`te ${e.kind === "granted" ? "g" : "r"}`}>
            <b>{C(`ev.${e.kind}`, { item: e.item })}{(e.undone_at || e.history_only) && <> <span className="q-chip">{C(e.undone_at ? "undone" : "historyOnly")}</span></>}</b>
            <p>{fmtFull(e.occurred_at, L)} · {src(e)}{e.version ? ` · ${C("version", { version: e.version })}` : ""}</p>
            {e.imported_at && <p>{C("importedOn", { date: fmtFull(e.imported_at, L) })}</p>}
            {e.note && <p>{C("deployNote", { note: e.note })}</p>}
            {m.path && e.source !== "manual" && <div className="ev">{C("pathLine", { path: m.path })}</div>}
            {m.evidence && <div className="ev">{consentEvidenceText(e.source, m, C)}</div>}
            {m.date_column && <div className="ev">{C("dateColumn", { column: m.date_column })}</div>}
            {m.subject_ip && <div className="ev">{C("subjectIp", { ip: m.subject_ip })}</div>}
            {(m.ip || m.ua) && <div className="ev">{C(m.by === "operator" ? "proofOperator" : m.via ? "proofServer" : "proof", { ip: m.ip ?? "-", ua: m.ua ?? "-" })}</div>}
            {e.body && <details className="ev"><summary>{C("proofBody")}</summary><p>{e.body}</p><p>{C("proofHash", { sha: e.sha ?? "" })}</p></details>}
          </div>; })}</div>
      )}
    </>;
  };

  const nt = await contactNotify(ctx, contact.id);
  // 센드를 켠 워크스페이스에만: 발송 메일·문자 받기(문의 답변 알림과 별개의 값)
  const sp = sendOn ? await contactSendPrefs(ctx.workspace.id, contact.id) : null;
  return (
    <div className="q-card q-shell q-cdetail">
      <header className="q-cd-top">
        <Link href={`/console/${ws}`} className="q-btn ghost icon" aria-label={t(L, "console.contactDetail.back")}><Icon name="chevronLeft" /></Link>
        <Link href={`/console/${ws}`} className="q-muted">{t(L, "console.contacts.title")}</Link><span className="q-muted" aria-hidden="true">/</span>
        <h1>{contact.label}</h1>
        {contact.draft && <span className="q-chip">{t(L, "console.contactDetail.draft")}</span>}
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
            const T = Object.fromEntries(["title", "mail", "mailOnHelp", "sms", "smsOnHelp", "chipOn", "chipOff", "note"].map((k) => [k, t(L, `send.contact.${k}`)]));
            T["via.console"] = t(L, SV.console);
            return <ContactSendPrefs mail={row(sp.mail)} sms={row(sp.sms)} T={T} />;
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
            {tabs.map(([k, l]) => (
              <Link key={k} href={k === "overview" ? base : `${base}?tab=${k}`} className="q-tab" aria-current={tab === k ? "page" : undefined}>
                {t(L, l)}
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
                  <div className="q-cd-h2">{t(L, "console.common.conversations")}</div>
                  <ConvList items={ov.cards.slice(0, 5)} />
                </div>
                <div>
                  <div className="q-cd-h2">{t(L, "console.contactDetail.recentActivity")}<Link href={`${base}?tab=activity`} className="q-link">{t(L, "console.contactDetail.allActivity")}</Link></div>
                  <Feed items={ov.activity.slice(0, 6)} />
                </div>
              </div>
            </>}
            {tab === "activity" && <ActTab />}
            {tab === "consent" && <ConsentTab />}
          </div>
        </section>
      </div>
    </div>
  );
}
