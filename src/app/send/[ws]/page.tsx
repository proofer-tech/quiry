import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { servicesOn } from "@/lib/services-on";
import { groupPreview, listSends, noticesOf, listStats, sendCounts, statusNotice, type GroupPreview, type SendListItem } from "@/lib/send-data";
import LkIcon from "@/app/link/LkIcon";
import Icon from "@/components/console/Icon";
import Pager from "@/components/console/Pager";
import PerPage from "@/app/form/PerPage";
import { ImportEmpty } from "@/components/import/ImportWindow";
import { importSendListText, importSendText } from "@/lib/import-props";
import { recentSends } from "@/lib/import";
import { SendImportButton, SendImportHost, SendImportMenu } from "../SendImport";
import { PER_OPTIONS } from "@/lib/forms-data";
import { createSendAction, deleteSendAction } from "../actions";
import { sendCtx } from "../title";
import { SendOff } from "../SendOff";
import { cancelable, cancelT } from "../cancel";
import { MailView } from "../MailView";
import { labels } from "../labels";
import { CancelButton } from "./s/[id]/CancelButton";
import { StatusNotice, type NoticeView } from "../StatusNotice";
import { baseUrl } from "@/lib/base-url";
import { monthDay, stamp, whenLabel } from "../fmt";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  return { title: t((await sendCtx((await params).ws)).locale, "send.console.list.docTitle") };
}

const TABS = ["all", "scheduled", "sent", "draft"] as const;

// 발송 목록(시안 NewsList). 메일 발송만 있다(문자는 2단계)
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ tab?: string; sys?: string; page?: string; per?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}`)}`);
  const ctx = await sendCtx(ws);
  await requirePermission(ctx, "send.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  if (!servicesOn(ctx.workspace.settings).send) return <SendOff L={L} slug={slug} />;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as (typeof TABS)[number]) : "all";
  const notice = await statusNotice(ctx.workspace.id);
  const nv = ((): NoticeView | null => {
    if (!notice) return null;
    const { st, sched, people, domain } = notice, c = `${baseUrl()}/console/${slug}/settings`;
    const plan = { href: `${c}/workspace`, label: t(L, "send.note.plan") };
    switch (st.state) {
      case "violation": return { tone: "dg", title: t(L, "send.note.vio.title"),
        body: (st.reason === "rate" ? t(L, "send.note.vio.rate") : t(L, "send.note.vio.complaints", { n: st.complaints, lim: 3 })) + (sched ? t(L, "send.note.vio.sched", { n: sched }) : "") + t(L, "send.note.vio.body"),
        ask: { label: t(L, "send.note.vio.ask"), ph: t(L, "send.note.vio.ph"), send: t(L, "send.note.vio.send"), sent: t(L, "send.note.vio.sent"), fail: t(L, "send.note.vio.fail") } };
      case "warning": return { tone: "warn", title: t(L, "send.note.warn.title"), body: t(L, "send.note.warn.body", { n: st.complaints, lim: 3 }) };
      case "domain": return { tone: "dg", title: domain ? t(L, "send.note.dom.title", { domain }) : t(L, "send.note.dom.titleNo"), body: t(L, "send.note.dom.body"), link: { href: `${c}/integrations`, label: t(L, "send.note.dom.go") } };
      case "ses": return { tone: "dg", title: t(L, "send.note.ses.title"), body: t(L, "send.note.ses.body") };
      case "limit_80": { const lim = st.limit ?? 0, used = st.used ?? 0; return { tone: "warn", title: t(L, "send.note.l80.title", { used }), body: t(L, "send.note.l80.body", { lim, left: Math.max(lim - used, 0) }), link: plan }; }
      case "limit_100": return { tone: "warn", title: t(L, "send.note.l100.title", { lim: st.limit ?? 0 }), body: sched ? t(L, "send.note.l100.body", { n: sched, people: people.toLocaleString() }) : t(L, "send.note.l100.bodyNo"), link: plan };
      default: return null;
    }
  })();
  // 시스템 알림은 처음에 빠져 있고 필터를 켜면(?sys=1) 보냄 기준으로 섞인다. 예약과 임시 저장에는 없다.
  const sys = sp.sys === "1";
  // 한 쪽의 수와 쪽 번호는 설문 목록과 같다. 통계와 탭의 수는 읽어 온 줄과 따로 센다
  const per = PER_OPTIONS.includes(Number(sp.per)) ? Number(sp.per) : PER_OPTIONS[0];
  const [cnt, stats] = await Promise.all([sendCounts(ctx.workspace.id, sys), listStats(ctx.workspace.id)]);
  // 보낸 메일, 예약, 초안이 하나도 없는지. 시스템 알림은 세지 않는다
  const other = sys ? await sendCounts(ctx.workspace.id, false) : cnt;
  const empty = other.all === 0;
  const hasSys = empty && (sys ? cnt.all : (await sendCounts(ctx.workspace.id, true)).all) > 0;
  // 빈 화면에서도 시스템 알림 보기를 켜면 그 줄은 보인다
  const showList = !empty || (sys && hasSys);
  const pages = Math.max(1, Math.ceil(cnt[tab] / per));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const { lines } = await listSends(ctx.workspace.id, { filter: tab, sys, offset: (page - 1) * per, limit: per });
  const rows = lines.flatMap((x) => (x.send ? [x.send] : []));
  const perQ = per === PER_OPTIONS[0] ? "" : `per=${per}`;
  const tabHref = (k: string) => { const q = [k === "all" ? "" : `tab=${k}`, sys ? "sys=1" : "", perQ].filter(Boolean).join("&"); return q ? `/console/${slug}?${q}` : `/console/${slug}`; };
  const sysHref = (() => { const q = [tab === "all" ? "" : `tab=${tab}`, sys ? "" : "sys=1", perQ].filter(Boolean).join("&"); return q ? `/console/${slug}?${q}` : `/console/${slug}`; })();
  const pageHref = (n: number) => { const q = [tab === "all" ? "" : `tab=${tab}`, sys ? "sys=1" : "", per === PER_OPTIONS[0] ? "" : `per=${per}`, n === 1 ? "" : `page=${n}`].filter(Boolean).join("&"); return q ? `/console/${slug}?${q}` : `/console/${slug}`; };
  const rate = (v: number | null) => (v === null ? "-" : `${Math.round(v)}%`);
  // 그룹 발송은 한 줄 묶음이고 펼치면 앞쪽 받는 사람의 결과가 보인다(시안 NewsListGroup). 전체는 받는 사람별 기록 화면
  const groups = new Map<string, GroupPreview>(await Promise.all(rows.filter((x) => x.group_kind).map(async (x) => [x.id, await groupPreview(x.id)] as const)));
  const notices = await noticesOf(ctx.workspace.id, rows);
  const mailT = labels(L, "send.group.mail", ["open", "title", "from", "to", "busy", "fail", "close"]);
  const write = ctx.can("send.write") && !ctx.workspace.locked_at;
  const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "-");
  const undo = write && !empty ? (await recentSends(ctx.workspace.id))[0] : undefined;
  const imp = importSendListText(L);
  const statusChip = (s: SendListItem) => s.status === "scheduled" || s.status === "sending" ? <><span className="sd-chip brand">{t(L, s.status === "sending" ? "send.status.sending" : "send.status.scheduled")}</span>{s.status === "sending" && s.carried_at ? <span className="sd-chip">{t(L, "send.status.carried")}</span> : null}</>
    : s.status === "sent" ? <span className="sd-chip ok">{t(L, "send.status.sent")}</span> : <span className="sd-chip">{t(L, "send.status.draft")}</span>;
  return (
    <SendImportHost ws={slug} labels={importSendText(L)} list={imp}>
    <div className="sd-shell">
      <header className="sd-top"><span className="sd-prod"><Icon name="send" /><span>{t(L, "send.console.product")}</span></span><span className="sd-vsep" /><span className="sd-muted">{ctx.workspace.name}</span>
        <nav className="sd-ttabs" aria-label={t(L, "send.tpl.nav")}><Link href={`/console/${slug}`} aria-current="page">{t(L, "send.tpl.navList")}</Link><Link href={`/console/${slug}/templates`}>{t(L, "send.tpl.navTpl")}</Link></nav></header>
      <main className="sd-content"><div className="sd-wrap">
        <header className="sd-head">
          <div><h1>{t(L, "send.console.list.title")}</h1><p className="sd-sub">{t(L, "send.console.list.sub")}</p></div>
          {write && (
            <div className="sd-head-acts">
              <form action={createSendAction.bind(null, slug)}><button type="submit" className="sd-btn"><LkIcon name="plus" />{t(L, "send.console.list.new")}</button></form>
              {!empty && <SendImportMenu text={imp} undo={undo && { id: undo.import_id, sends: undo.sends }} />}
            </div>
          )}
        </header>
        {nv && <StatusNotice ws={slug} v={nv} />}
        {!empty && <div className="sd-stats">
          <div className="sd-stat"><b>{stats.open === null ? "-" : `${stats.open}%`}</b><span>{t(L, "send.console.list.statOpen")}</span><small>{t(L, "send.console.list.statOpenSub")}</small></div>
          <div className="sd-stat"><b>{stats.click === null ? "-" : `${stats.click}%`}</b><span>{t(L, "send.console.list.statClick")}</span><small>{t(L, "send.console.list.statClickSub")}</small></div>
          <div className="sd-stat"><b>{stats.month === null ? "-" : stats.month.toLocaleString()}</b><span>{t(L, "send.console.list.statMonth")}</span></div>
        </div>}
        {(!empty || hasSys) && <nav className="sd-tabs sd-tabbar" aria-label={t(L, "send.console.list.tabs")}>
          {!empty && TABS.map((k) => <Link key={k} href={tabHref(k)} aria-current={tab === k ? "page" : undefined}>{t(L, `send.console.list.tab.${k}`)} <small>{cnt[k]}</small></Link>)}
          <Link className="sd-sysf" href={sysHref} title={t(L, "send.console.list.sysTitle")}><input type="checkbox" checked={sys} readOnly tabIndex={-1} aria-hidden="true" />{t(L, "send.console.list.sys")}<small>{t(L, "send.console.list.sysSub")}</small></Link>
        </nav>}
        {showList && <div className="sd-list sd-sends" role="table" aria-label={t(L, "send.console.list.table")}>
          <div className="sd-row hd" role="row">
            <span role="columnheader">{t(L, "send.console.list.col.send")}</span><span role="columnheader">{t(L, "send.console.list.col.recipients")}</span>
            <span role="columnheader">{t(L, "send.console.list.col.open")}</span><span role="columnheader">{t(L, "send.console.list.col.click")}</span><span role="columnheader">{t(L, "send.console.list.col.reply")}</span><span role="columnheader" />
          </div>
          {lines.map((ln) => {
            const d = ln.sys;
            if (d) return (
              <div key={d.id} className="sd-row" role="row">
                <div className="sd-ttl" role="cell">
                  <span className="l1"><span className="sd-name">{d.subject || t(L, "send.common.noSubject")}</span><span className="sd-chip ok">{t(L, "send.status.sent")}</span><span className="sd-chip">{t(L, d.channel === "sms" ? "send.channel.sms" : "send.channel.mail")}</span><span className="sd-sys">{t(L, "send.console.list.sysChip")}</span></span>
                  <span className="l2 sd-muted">{t(L, "send.console.list.when.sent", { date: monthDay(d.sent_at, L) })}</span>
                </div>
                <span className="n" role="cell">1</span>
                <span className="n" role="cell">{d.channel === "mail" ? (d.opened ? "100%" : "0%") : "-"}</span>
                <span className="n" role="cell">{d.channel === "mail" ? (d.clicked ? "100%" : "0%") : "-"}</span>
                <span className="n" role="cell">-</span>
                <span className="sd-acts" role="cell" />
              </div>
            );
            const s = ln.send!;
            const g = groups.get(s.id);
            if (g && s.group_kind) {
              const title = s.subject || t(L, `send.group.kind.${s.group_kind}`);
              const nt = notices.get(s.group_key ?? "");
              // 묶음 키는 안쪽 값이다: 변경 알림은 약관 이름과 판으로 바꾸고, 나머지는 기간만 남긴다(뒤의 사이트 id 는 뺀다)
              const what = s.group_kind === "change" ? (nt ? `${nt.item} ${nt.version}` : "") : (s.group_key ?? "").split(":")[0];
              return (
              <details key={s.id} className="sd-gb" role="rowgroup" aria-label={t(L, "send.group.aria", { title, n: g.total })}>
                <summary className="sd-row" role="row">
                  <div className="sd-ttl" role="cell">
                    <span className="l1"><span className="sd-name">{title}</span>{statusChip(s)}<span className="sd-chip">{t(L, "send.channel.mail")}</span><span className="sd-chip brand">{t(L, "send.group.chip")}</span><span className="sd-sys">{t(L, "send.console.list.sysChip")}</span></span>
                    <span className="l2 sd-muted">{[t(L, `send.group.kind.${s.group_kind}`), what, whenLabel(s, L)].filter(Boolean).join(" · ")}</span>
                  </div>
                  <span className="n" role="cell">{g.total.toLocaleString()}</span>
                  <span className="n" role="cell">{pct(s.opened, s.sent)}</span>
                  <span className="n" role="cell">{pct(s.clicked, s.sent)}</span>
                  <span className="n" role="cell">{s.replied}</span>
                  <span className="sd-acts sd-gtgl" role="cell"><span className="o">{t(L, "send.group.open")}</span><span className="c">{t(L, "send.group.close")}</span></span>
                </summary>
                <div className="sd-gsub" role="table" aria-label={t(L, "send.group.table")}>
                  <div className="sd-grow hd" role="row"><span>{t(L, "send.group.col.who")}</span><span>{t(L, "send.group.col.result")}</span><span className="r">{t(L, "send.group.col.sent")}</span><span className="r">{t(L, "send.group.col.opened")}</span><span className="r">{t(L, "send.group.col.mail")}</span></div>
                  {g.rows.map((r) => {
                    const st = r.bounced_at ? "bounced" : r.opened_at ? "opened" : r.status === "sent" ? "received" : r.status === "failed" ? "failed" : r.status === "skipped" ? "skipped" : s.status === "scheduled" ? "waiting" : "queued";
                    return (
                      <div key={r.id} className="sd-grow" role="row">
                        <span className="who"><b>{r.name || r.email}</b>{r.name && <small>{r.email}</small>}</span>
                        <span className={`sd-gst ${st}`}>{t(L, `send.group.st.${st}`)}</span>
                        <span className="r n">{r.sent_at ? stamp(r.sent_at, L) : "-"}</span>
                        <span className="r n">{r.opened_at ? stamp(r.opened_at, L) : "-"}</span>
                        <span className="r"><MailView ws={slug} id={s.id} rid={r.id} aria={t(L, "send.group.mail.aria", { who: r.name || r.email })} T={mailT} /></span>
                      </div>
                    );
                  })}
                  <div className="sd-gfoot"><span>{t(L, "send.group.foot", { total: g.total.toLocaleString(), n: g.rows.length, bounced: g.bounced, failed: g.failed })}</span><span className="acts"><Link prefetch={false} href={`/console/${slug}/s/${s.id}/archive`}>{t(L, "send.group.all")}</Link>{s.status === "scheduled" && cancelable(ctx, s) && <CancelButton ws={slug} id={s.id} T={cancelT(L, s, nt)} small />}</span></div>
                </div>
              </details>
              );
            }
            return (
            <div key={s.id} className="sd-row" role="row">
              <div className="sd-ttl" role="cell">
                <span className="l1">{s.import_id
                  // 가져온 발송은 본문이 없어 여는 화면이 없다
                  ? <><span className="sd-name">{s.subject || t(L, "send.common.noSubject")}</span><span className="sd-chip got">{t(L, "import.send.got")}</span></>
                  : <><Link prefetch={false} className="sd-name sd-stretch" href={`/console/${slug}/s/${s.id}`}>{s.subject || t(L, "send.common.noSubject")}</Link>{statusChip(s)}</>}</span>
                <span className="l2 sd-muted">{whenLabel(s, L)}</span>
              </div>
              <span className="n" role="cell">{!s.import_id ? (s.recipient_count ? s.recipient_count.toLocaleString() : "-") : s.imported_recipients === null ? "-" : t(L, "import.send.people", { n: s.imported_recipients.toLocaleString() })}</span>
              <span className="n" role="cell">{s.import_id ? rate(s.imported_open_rate) : s.status === "sent" ? pct(s.opened, s.sent) : "-"}</span>
              <span className="n" role="cell">{s.import_id ? rate(s.imported_click_rate) : s.status === "sent" ? pct(s.clicked, s.sent) : "-"}</span>
              <span className="n" role="cell">{s.status === "sent" && !s.import_id ? s.replied : "-"}</span>
              <span className="sd-acts" role="cell">
                {write && s.status === "draft" && <form action={deleteSendAction.bind(null, slug, s.id)}><button type="submit" className="sd-ib" aria-label={t(L, "send.common.delete")} title={t(L, "send.common.delete")}><LkIcon name="trash" /></button></form>}
              </span>
            </div>
            );
          })}
          {!lines.length && <div className="sd-empty">{t(L, "send.console.list.empty")}</div>}
        </div>}
        {showList && lines.length > 0 && (
          <nav className="sd-foot" aria-label={t(L, "send.console.list.pages")}>
            <span>{t(L, "form.fl.range", { total: cnt[tab], from: (page - 1) * per + 1, to: (page - 1) * per + lines.length })}</span>
            <Pager cls="sd" page={page} pages={pages} href={pageHref} prev={t(L, "form.fl.prev")} next={t(L, "form.fl.next")} />
            <PerPage per={per} options={PER_OPTIONS} locale={L} />
          </nav>
        )}
      </div>
      {!showList && (
        <ImportEmpty app="send" title={imp.emptyTitle} sub={imp.emptySub}>
          {write && <SendImportButton label={imp.title} />}
        </ImportEmpty>
      )}
      </main>
    </div>
    </SendImportHost>
  );
}
