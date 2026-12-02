import Link from "next/link";
import { redirect } from "next/navigation";
import { t, tn } from "@/lib/i18n";
import { requireAccount } from "@/lib/console-auth";
import { contactDetail, membersOf, mergeCandidates } from "@/lib/console-data";
import { contactOverview, fmtDuration, type Activity, type ConvCard } from "@/lib/crm-data";
import { db } from "@/lib/db";
import { logProcessing } from "@/lib/processing-log";
import ContactEditor from "@/components/console/ContactEditor";
import MergeButton from "@/components/console/MergeButton";
import ConfirmDialog from "@/components/console/ConfirmDialog";
import { deleteContact } from "../actions";
import { deviceLabel, fmtFull, fmtShort, initial } from "@/components/console/fmt";
import ContactLink from "@/components/console/ContactLink";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import SiteIcon from "@/components/console/SiteIcon";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { open: "console.common.status.open", snoozed: "console.common.status.snoozed", closed: "console.common.status.closed" };
const TABS = [["overview", "console.contactDetail.tab.overview"], ["convs", "console.common.conversations"], ["activity", "console.contactDetail.tab.activity"]] as const;
const ACT_ICON: Record<Activity["kind"], React.ComponentProps<typeof Icon>["name"]> = {
  start: "message", reply: "message", notice: "mail", status: "check", assign: "user", identity: "user", merge: "user", edit: "pencil",
};
const watching = (d: { panel_open: boolean; last_active_at: string | null }) => d.panel_open && !!d.last_active_at && Date.now() - Date.parse(d.last_active_at) < 45_000;

// 고객 상세: 왼쪽 프로필과 고객 정보, 오른쪽 개요/문의/활동
export default async function ContactPage({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<{ tab?: string; edit?: string; e?: string }> }) {
  const { ws, id } = await params;
  const { tab: tabParam, edit, e } = await searchParams;
  const tab = TABS.some(([k]) => k === tabParam) ? tabParam! : "overview";
  const ctx = await requireAccount(ws, `/console/${ws}/contacts/${id}`);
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
  const ov = await contactOverview(ctx, id, nameOf);
  const base = `/console/${ws}/contacts/${id}`;
  const editing = edit === "1" && ctx.can("contact.edit");
  const inboxHref = (c: ConvCard | { id: string; status: string }) => `/console/${ws}/inbox?f=all&s=${c.status}&c=${c.id}`;
  const open = ov.cards.find((c) => c.status === "open");
  const live = contact.devices.some(watching);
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
  const ConvList = ({ items }: { items: ConvCard[] }) => items.length === 0 ? <p className="q-empty">{t(L, "console.common.noConversations")}</p> : (
    <div className="q-clist">
      {items.map((c) => (
        <Link key={c.id} href={inboxHref(c)} className="q-citem">
          <span className={`q-cst${c.status === "open" ? " on" : ""}`} aria-label={st(c.status)} />
          <span className="q-cm">
            <span className="q-ct"><b>{c.title}</b><time dateTime={c.at} title={fmtFull(c.at, L)}>{fmtShort(c.at, L)}</time></span>
            {c.preview && <span className="q-cp">{c.previewMine ? t(L, "console.contactDetail.previewMember", { preview: c.preview }) : c.preview}</span>}
            <span className="q-cf">
              {c.site && <span className="q-site"><SiteIcon src={c.site.favicon} name={c.site.name} />{c.site.name}</span>}
              <span>{st(c.status)} · {c.assignee ?? t(L, "console.common.unassigned")}</span>
              <span>{tn(L, "console.contactDetail.messageCount", c.messages)}</span>
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
  const Feed = ({ items }: { items: Activity[] }) => items.length === 0 ? <p className="q-empty">{t(L, "console.contactDetail.noActivity")}</p> : (
    <ol className="q-feed">
      {items.map((a, i) => (
        <li key={i} className={`q-ev ${a.kind}`}>
          <span className="dot" aria-hidden="true"><Icon name={ACT_ICON[a.kind]} /></span>
          <p>{a.text}{a.sub && <em> {a.sub}</em>}</p>
          <time dateTime={a.at} title={fmtFull(a.at, L)}>{fmtShort(a.at, L)}</time>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="q-card q-shell q-cdetail">
      <header className="q-cd-top">
        <Link href={`/console/${ws}/contacts`} className="q-btn ghost icon" aria-label={t(L, "console.contactDetail.back")}><Icon name="chevronLeft" /></Link>
        <Link href={`/console/${ws}/contacts`} className="q-muted">{t(L, "console.contacts.title")}</Link><span className="q-muted" aria-hidden="true">/</span>
        <h1>{contact.label}</h1>
        {live && <span className="q-chip success dot">{t(L, "console.common.viewing")}</span>}
        <span className="end">
          {ctx.can("contact.edit") && <Link href={`${base}?edit=1#contact-edit`} className="q-btn outline"><Icon name="pencil" />{t(L, "console.contactDetail.addNote")}</Link>}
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
            <div className="q-chips"><span className="q-chip brand">{t(L, contact.source === "channeltalk" ? "console.common.channelTalk" : "console.common.widget")}</span>{contact.external_id && <span className="q-chip">{t(L, "console.contactDetail.registeredUser")}</span>}</div>
            </div>
          </div>

          <section>
            <h2 className="q-cd-h">{t(L, "console.common.customerDetails")}{ctx.can("contact.edit") && <Link href={editing ? base : `${base}?edit=1#contact-edit`} className="q-link">{t(L, editing ? "common.close" : "common.edit")}</Link>}</h2>
            <dl className="q-ckvs">
              <Row icon="user" label={t(L, "console.common.name")}>{contact.name ?? <span className="q-none">{t(L, "common.none")}</span>}</Row>
              <Row icon="mail" label={t(L, "console.common.email")}><Ident list={email} /></Row>
              <Row icon="phone" label={t(L, "console.common.mobile")}><Ident list={phone} /></Row>
              <Row icon="hash" label={t(L, "console.common.userId")}>{contact.external_id ?? <span className="q-none">{t(L, "common.none")}</span>}</Row>
              <Row icon="clock" label={t(L, "console.common.lastSeen")}>{contact.last_seen_at ? fmtShort(contact.last_seen_at, L) : <span className="q-none">{t(L, "common.none")}</span>}</Row>
              <Row icon="globe" label={t(L, "console.common.sites")}>{ov.sites.length ? ov.sites.map((s) => <span key={s.id} className="q-site"><SiteIcon src={s.favicon} name={s.name} />{s.name}</span>) : <span className="q-none">{t(L, "common.none")}</span>}</Row>
              <Row icon="file" label={t(L, "console.contactDetail.firstPage")}><span title={ov.firstPage ?? undefined}>{ov.firstPage ?? <span className="q-none">{t(L, "common.none")}</span>}</span></Row>
            </dl>
            {!ctx.can("contact.pii.read") && contact.identities.length > 0 && <p className="q-muted">{t(L, "console.contactDetail.piiHidden")}</p>}
          </section>

          <section id="contact-edit" className="q-cd-memo">
            {editing ? <ContactEditor ws={ws} contactId={contact.id} name={contact.name} memo={contact.memo} canEdit locale={L} /> : (
              <>
                <h3>{t(L, "console.common.customerNote")}</h3>
                {contact.memo ? <p className="q-cnote">{contact.memo}</p> : <p><span className="q-none">{t(L, "common.none")}</span></p>}
              </>
            )}
          </section>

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
                      <span className="q-muted">{t(L, c.kind === "email" ? "console.contactDetail.dupSameEmail" : "console.contactDetail.dupSameMobile", { value: c.value })}</span>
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
            {tab === "convs" && <ConvList items={ov.cards} />}
            {tab === "activity" && <Feed items={ov.activity} />}
          </div>
        </section>
      </div>
    </div>
  );
}
