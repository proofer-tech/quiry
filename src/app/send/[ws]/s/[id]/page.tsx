import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { listTemplates } from "@/lib/send-templates";
import { featureAvailable, servicesOn } from "@/lib/services-on";
import { cleanAudience, getSend, loadSendWs, noticesOf, recipientMail, reportOf, senderChoices, type Report } from "@/lib/send-data";
import { listSenders } from "@/lib/send-senders";
import { visibleSites } from "@/lib/settings/sites";
import { linkBaseUrl, sendBaseUrl } from "@/lib/base-url";
import LkIcon from "@/app/link/LkIcon";
import Icon from "@/components/console/Icon";
import { rpc } from "@/lib/db";
import { membersOf } from "@/lib/console-data";
import { loadCreditRates } from "@/lib/credit-rates";
import Composer from "../../../Composer";
import { duplicateSendAction } from "../../../actions";
import { COMPOSE_LABELS, labels } from "../../../labels";
import { sendCtx } from "../../../title";
import { dayTime } from "../../../fmt";
import { SendOff } from "../../../SendOff";
import { CancelButton } from "./CancelButton";
import { cancelable, cancelT } from "../../../cancel";
import { SendingWatch } from "./SendingWatch";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string; id: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  const { ws, id } = await params;
  const ctx = await sendCtx(ws);
  const s = servicesOn(ctx.workspace.settings).send && ctx.can("send.read") ? await getSend(ctx.workspace.id, id) : null;
  return s && !s.import_id ? { title: s.subject || t(ctx.locale, "send.common.noSubject") } : {};
}

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "-");

// 임시 저장은 작성 화면(NewsCompose), 예약과 보낸 것은 결과 화면(NewsReport)
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<{ tpl?: string }> }) {
  const { ws, id } = await params;
  const { tpl } = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}/s/${id}`)}`);
  const ctx = await sendCtx(ws);
  await requirePermission(ctx, "send.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  if (!servicesOn(ctx.workspace.settings).send) return <SendOff L={L} slug={slug} />;
  const s = await getSend(ctx.workspace.id, id);
  const linkOk = servicesOn(ctx.workspace.settings).link && ctx.can("link.read");
  if (!s) notFound();
  if (s.import_id) redirect(`/console/${slug}`); // 가져온 발송은 본문과 받는 사람이 없어 열 화면이 없다
  const sw = await loadSendWs(ctx.workspace.id);

  if (s.status === "draft") {
    if (!ctx.can("send.write")) redirect(`/console/${slug}`);
    const opened = tpl ? (await listTemplates(ctx.workspace.id, "mail")).find((x) => x.id === tpl && !x.system) : undefined;
    const [rows, sites, members] = await Promise.all([listSenders(ctx.workspace.id), visibleSites(ctx), membersOf(ctx)]);
    const senders = (await senderChoices(ctx.workspace.id, rows, s.widget_id ?? null)).map(({ row: x, site: widgetId, on, own }) => {
      const site = sites.find((v) => x.sites.includes(v.id)) ?? sites[0];
      return { key: x.id, name: x.name || x.local_part, sub: x.address, icon: site?.icon ?? null, href: "#", widgetId, on, own };
    });
    return (
      <Composer mailRate={(await loadCreditRates()).send_mail} credits={await rpc<number | null>("credit_available", { p_ws: ctx.workspace.id }).then((v) => (v == null ? null : Number(v))).catch(() => null)} ws={slug} senders={senders} widgetId={s.widget_id ?? null} id={s.id} subject={s.subject} preheader={s.preheader} purpose={s.purpose} adLocked={!featureAvailable("send.ad", servicesOn(ctx.workspace.settings))} blocks={s.blocks} audience={s.audience.mode ? cleanAudience(s.audience) : s.audience}
        sender={sw.sender} brandName={ctx.workspace.name} hideBrand={sw.hide_brand} linkOn={sw.link_enabled} canDeliver={ctx.can("send.deliver")} members={members.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, L))} meId={ctx.account.id}
        T={labels(L, "send.compose", COMPOSE_LABELS)} locale={L} sites={(await visibleSites(ctx)).map((x) => ({ key: x.key, name: x.name, sub: x.domain, icon: x.icon, href: "#" }))} tpl={opened ? { id: opened.id, name: opened.name } : null} />
    );
  }

  const r = (await reportOf(ctx.workspace.id, id)) as Report; // 가져온 발송은 위에서 목록으로 보냈다
  const notice = (await noticesOf(ctx.workspace.id, [s])).get(s.group_key ?? "");
  const canCancel = s.status === "scheduled" && cancelable(ctx, s);
  const mail = s.status === "scheduled" ? await recipientMail(ctx.workspace.id, id) : null; // 나가기 전에 내용을 확인한다
  const base = r.sent || s.recipient_count;
  const max = Math.max(1, ...r.hours);
  const sending = s.status === "sending";
  const scheduled = s.status === "scheduled";
  const live = sending ? "send.report.accruing" : "";
  const nowHour = sending ? (() => { const t0 = s.started_at ?? s.scheduled_at; return t0 ? Math.floor((Date.now() - Date.parse(t0)) / 3600_000) : -1; })() : -1;
  const write = ctx.can("send.write") && !ctx.workspace.locked_at;
  return (
    <div className="sd-shell">
      <header className="sd-top">
        <Link href={`/console/${slug}`} className="sd-ib" aria-label={t(L, "send.compose.back")} title={t(L, "send.compose.back")}><LkIcon name="left" /></Link>
        <span className="sd-prod"><Icon name="send" /><span>{t(L, "send.console.product")}</span></span><span className="sd-vsep" /><span className="sd-muted">{ctx.workspace.name}</span>
      </header>
      <main className="sd-content"><div className="sd-wrap">
        <header className="sd-head">
          <div>
            <h1>{s.subject || t(L, "send.common.noSubject")}</h1>
            <p className="sd-sub">
              <span className={`sd-chip ${scheduled || sending ? "brand" : "ok"}${sending ? " ing" : ""}`}>{t(L, sending ? "send.status.sending" : scheduled ? "send.status.scheduled" : "send.status.sent")}</span>{" "}
              {sending && (s.started_at ?? s.scheduled_at) ? t(L, "send.report.startedAt", { time: dayTime((s.started_at ?? s.scheduled_at)!, L), n: s.recipient_count }) : scheduled && s.scheduled_at ? t(L, "send.report.scheduledAt", { time: dayTime(s.scheduled_at, L), n: s.recipient_count }) : s.sent_at ? t(L, "send.report.sentAt", { time: dayTime(s.sent_at, L), n: r.sent }) : ""}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {!scheduled && !sending && <Link className="sd-btn outline" href={`/console/${slug}/s/${id}/archive`}>{t(L, "send.report.archive")}</Link>}
            {write && <form action={duplicateSendAction.bind(null, slug, id)}><button type="submit" className="sd-btn outline">{t(L, "send.report.duplicate")}</button></form>}
            {canCancel && <CancelButton ws={slug} id={id} T={cancelT(L, s, notice)} back={s.group_kind ? `/console/${slug}` : undefined} />}
          </div>
        </header>
        {sending && <SendingWatch sent={r.sent} total={s.recipient_count} bounced={r.bounced} T={labels(L, "send.report", ["progSent", "progPoll", "progNow", "progAgo", "progLeft", "progBounced", "progNote", "progAria"])} />}
        {mail && <section className="sd-card"><h2>{t(L, "send.report.mail")}<small>{t(L, "send.report.mailSub", { who: mail.name || mail.to })}</small></h2>
          <iframe className="sd-mailv" title={t(L, "send.report.mail")} sandbox="" srcDoc={mail.html} /></section>}
        {!scheduled && (<>
          <div className="sd-stats sd-stats5">
            <div className="sd-stat"><span>{t(L, "send.report.received")}{sending && <> <span className="sd-live">{t(L, live)}</span></>}</span><b>{r.sent.toLocaleString()}</b><small>{t(L, "send.report.bounced", { n: r.bounced })}</small></div>
            <div className="sd-stat"><span>{t(L, "send.report.opened")}</span><b>{r.opened.toLocaleString()}</b><small>{pct(r.opened, base)}</small></div>
            <div className="sd-stat"><span>{t(L, "send.report.clicked")}</span><b>{r.clicked.toLocaleString()}</b><small>{pct(r.clicked, base)}</small></div>
            <div className={`sd-stat${sending ? " wait" : ""}`}><span>{t(L, "send.report.replied")}</span><b>{r.replied.toLocaleString()}</b><small>{t(L, "send.report.repliedSub")}</small></div>
            <div className={`sd-stat${sending ? " wait" : ""}`}><span>{t(L, "send.report.unsub")}</span><b>{r.unsub.toLocaleString()}</b><small>{pct(r.unsub, base)}</small></div>
          </div>
          {s.excluded && ((s.excluded.off ?? 0) > 0 || (s.excluded.bounced ?? 0) > 0) && <div className="sd-note"><LkIcon name="info" /><span>{t(L, "send.report.excluded", { off: s.excluded.off ?? 0, bounced: s.excluded.bounced ?? 0 })}</span></div>}
          <section className="sd-card">
            <h2>{t(L, "send.report.hours")}<small>{t(L, "send.report.hoursSub")}</small></h2>
            <div className="sd-bars" role="img" aria-label={t(L, "send.report.hours")}>{r.hours.map((n, i) => <span key={i} className={i === nowHour ? "now" : undefined} style={{ height: `${Math.max(2, (n / max) * 100)}%` }} title={i === nowHour ? t(L, "send.report.hoursNow") : `${i}h · ${n}`} />)}</div>
            {sending && <p className="sd-bx sd-muted">{t(L, "send.report.hoursLive")}</p>}
          </section>
          <section className="sd-card">
            <h2>{t(L, "send.report.links")}<small>{s.links && Object.keys(s.links).length ? t(L, "send.report.linksSub") : t(L, "send.report.linksOff")}</small></h2>
            {r.links.length ? <ul className="sd-linklist">{r.links.map((l) => {
              const name = `${l.url}${l.short ? ` · ${l.short.replace(/^https?:\/\//, "")}` : ""}`;
              const cnt = l.recipients ? t(L, "send.report.linkPeople", { n: l.recipients }) : l.clicks > 0 ? t(L, "send.report.linkClicks", { n: l.clicks }) : l.recipients;
              if (!(l.short && l.link_id && linkOk)) return <li key={l.url}><span className="sd-mono">{name}</span><b>{cnt}</b></li>;
              const go = t(L, "send.report.linkOpen");
              return <li key={l.url}><a className="br go" href={`${linkBaseUrl()}/console/${slug}/links/${l.link_id}`} title={go} aria-label={`${name}, ${cnt}, ${go}`}><span className="sd-mono">{name}</span><b>{cnt}</b><LkIcon name="right" /></a></li>;
            })}</ul> : <p className="sd-muted">{t(L, "send.report.noLinks")}</p>}
          </section>
          <section className="sd-card">
            <h2>{t(L, "send.report.replies")}<small>{t(L, "send.report.repliesSub")}</small></h2>
            {r.replies.length ? <ul className="sd-linklist">{r.replies.map((x) => (
              <li key={x.recipient_id}><span><b>{x.name || x.email}</b> {x.preview}</span>
                {x.conversation_id && <a className="sd-link" href={`${sendBaseUrl().replace("://send.", "://")}/console/${slug}/inbox?c=${x.conversation_id}`}>{t(L, "send.report.openConv")}</a>}</li>))}</ul> : <p className="sd-muted">{t(L, "send.report.noReplies")}</p>}
          </section>
        </>)}
      </div></main>
    </div>
  );
}
