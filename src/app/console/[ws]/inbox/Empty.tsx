import Link from "next/link";
import { t, type Locale } from "@/lib/i18n";
import { everConversation, inboxEmptyInfo, inboxToday, siteQuiet, startState, workspaceTz, type TodayGroupRow, type TodayRow } from "@/lib/inbox-today";
import { installCode } from "@/lib/install-code";
import { chatBaseUrl } from "@/lib/base-url";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import { FormGroupLink } from "@/components/console/FormGroup";
import AvatarStack from "@/components/AvatarStack";
import InboxStart from "@/components/console/InboxStart";
import CopyButton from "../settings/widgets/CopyButton";
import { InboxImportRow } from "./InboxImport";

type Ctx = Parameters<typeof inboxEmptyInfo>[0];
type Href = (o: Record<string, string | undefined>) => string;
const E = (L: Locale, k: string, v?: Record<string, string | number>) => t(L, `console.inboxEmpty.${k}`, v);

// 목록 칸이 비어 있을 때: 왜 비었는지에 따라 안내가 다르다(시안 ConsoleInboxEmpty, Zero, First)
export async function ListEmpty({ ctx, site, filterLabel, filter, status, statusLabel, q, hasAdv, href, clearHref }: {
  ctx: Ctx; site: string | null; filterLabel: string; filter: string; status: string; statusLabel: string; q: string; hasAdv: boolean; href: Href; clearHref: string;
}) {
  const L = ctx.locale;
  if (q || hasAdv) {
    return (
      <div className="es" role="status">
        <b>{q ? E(L, "noMatch", { q }) : t(L, "console.listFilter.emptyConv")}</b>
        <div className="es-acts"><Link className="q-btn outline" href={clearHref}>{t(L, "console.listFilter.clear")}</Link></div>
      </div>
    );
  }
  // 사이트를 골랐는데 그 사이트에 문의가 한 번도 없으면(워크스페이스 전체에 있을 때) 그 사이트 안내
  if (site) {
    const sq = await siteQuiet(ctx, site);
    if (sq.never && (await everConversation(ctx))) {
      return (
        <div className="es" role="status">
          <span className="es-ic"><Icon name="inbox" /></span>
          <b>{E(L, "quietTitle", { site: sq.name ?? "" })}</b><p>{E(L, "quietBody")}</p>
          <div className="es-acts"><Link className="q-btn outline" href={href({ w: undefined, c: undefined })}>{E(L, "quietAll")}</Link></div>
        </div>
      );
    }
  }
  const info = await inboxEmptyInfo(ctx, site);
  if (!info.ever) {
    const s = (await startState(ctx)).first;
    return (
      <div className="es" role="status">
        <span className="es-ic"><Icon name="inbox" /></span>
        <b>{E(L, "firstTitle")}</b><p>{E(L, "firstBody")}</p>
        <div className="es-acts">
          {s ? <>
            <CopyButton className="q-btn" label={E(L, "copyCode")} locale={L} text={installCode(ctx.workspace.slug, s.key)} />
            <a className="q-btn outline" href={`${chatBaseUrl()}/w/${ctx.workspace.slug}/${s.key}`} target="_blank" rel="noreferrer">{E(L, "testSend")}</a>
          </> : <Link className="q-btn" href={`/console/${ctx.workspace.slug}/settings/sites/new`}>{E(L, "stepSite")}</Link>}
        </div>
      </div>
    );
  }
  if (status === "open" && info.open === 0) {
    const snz = info.snoozed > 0 ? href({ s: "snoozed", f: filter === "unassigned" || filter === "unread" ? "all" : filter, c: undefined }) : null;
    return (
      <div className="es" role="status">
        <svg className="es-art" viewBox="0 0 220 120" aria-hidden="true">
          <circle className="es-bg" cx="110" cy="60" r="56" />
          <path className="es-draw" pathLength="1" d="M 22 78 C 52 40 78 96 104 66" fill="none" strokeWidth="6" strokeLinecap="round" />
          <path className="es-draw2" pathLength="1" d="M 198 78 C 168 40 142 96 116 66" fill="none" strokeWidth="6" strokeLinecap="round" />
          <g className="es-bow"><path d="M110 64 C 92 44 84 66 104 68 Z" /><path d="M110 64 C 128 44 136 66 116 68 Z" /><circle className="es-knot" cx="110" cy="66" r="6" /><path d="M106 70 l-8 18 M114 70 l8 18" fill="none" strokeWidth="5" strokeLinecap="round" /></g>
        </svg>
        <b>{E(L, "zeroTitle")}</b><p>{E(L, "zeroBody")}</p>
        {snz && <div className="es-acts"><Link className="q-btn ghost" href={snz}>{E(L, "showSnoozed", { n: info.snoozed })}</Link></div>}
      </div>
    );
  }
  const others = info.open > 0;
  return (
    <div className="es" role="status">
      <span className="es-ic"><Icon name="inbox" /></span>
      <b>{E(L, "viewEmpty", { view: filterLabel, status: L === "en" ? statusLabel.toLowerCase() : statusLabel })}</b>
      {others && <p>{E(L, "othersWaiting")}</p>}
      {others && (
        <div className="es-acts">
          {filter !== "unassigned" && info.unassigned > 0 && <Link className="q-btn outline" href={href({ f: "unassigned", s: "open", c: undefined })}>{E(L, "showUnassigned", { n: info.unassigned })}</Link>}
          {(filter !== "all" || status !== "open") && <Link className="q-btn ghost" href={href({ f: "all", s: "open", c: undefined })}>{E(L, "showAllOpen", { n: info.open })}</Link>}
        </div>
      )}
    </div>
  );
}

const minutesOf = (ms: number, L: Locale) => { const m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? E(L, m % 60 ? "hoursMin" : "hours", { h, m: m % 60 }) : E(L, "minutes", { n: m }); };
const waitOf = (iso: string, L: Locale) => { const m = Math.max(1, Math.floor((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? E(L, "waitMin", { n: m }) : E(L, "waitHour", { n: Math.floor(m / 60) }); };

function Row({ r, L, href, tz, ok }: { r: TodayRow; L: Locale; href: string; tz: string; ok: boolean }) {
  const who = r.site ? `${r.label} · ${r.site}` : r.label;
  const time = new Intl.DateTimeFormat(L === "en" ? "en-US" : "ko-KR", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(r.at));
  return (
    <Link className="td-row" href={href}>
      <Avatar who={r.avatar} label={r.label} size="sm" />
      <span><b>{who}</b><small>{r.preview}</small></span>
      {ok ? <span className="td-ok"><Icon name="check" />{r.by ? `${time} · ${r.by}` : time}</span> : <span className="td-wait"><Icon name="clock" />{waitOf(r.at, L)}</span>}
    </Link>
  );
}

// 같은 설문 응답 묶음 한 줄(시안 ConsoleInboxFormGroup 의 오늘 화면 버전). 누르면 목록의 묶음이 펼쳐진 채로 열린다
function GroupRow({ r, L, ws, href }: { r: TodayGroupRow; L: Locale; ws: string; href: string }) {
  const stack = r.avatars.filter((a) => a.avatar_animal).map((a) => ({ animal: a.avatar_animal!, color: (a.avatar_color ?? "sky") as "sky" }));
  return (
    <FormGroupLink className="td-row" ws={ws} formId={r.form_id} href={href}>
      <span className="av" aria-hidden="true" style={{ background: "#E8F6F7", color: "#0E7581" }}><Icon name="form" /></span>
      <span><b>{r.title}</b><small>{t(L, "console.inbox.groupSummary", { count: r.count })}</small></span>
      <span className="td-wait"><AvatarStack items={stack.slice(0, 3)} more={Math.max(0, stack.length - 3)} size="sm" label={t(L, "console.inbox.groupAvatars", { count: r.count })} /><Icon name="clock" />{waitOf(r.at, L)}</span>
    </FormGroupLink>
  );
}

// 문의를 고르지 않았을 때 오른쪽 큰 칸. 문의가 한 번도 없는 워크스페이스는 시작하기, 그 밖에는 오늘 현황
export async function RightPanel({ ctx, href, siteId, vapid }: { ctx: Ctx; href: Href; siteId: string | null; vapid: string | null }) {
  const L = ctx.locale, ws = ctx.workspace.slug;
  if (!(await everConversation(ctx))) {
    const st = await startState(ctx);
    const first = st.first;
    return (
      <section className="q-conv" aria-label={E(L, "label")}>
        <InboxStart locale={L} ws={ws} vapidPublicKey={vapid} siteName={first?.name ?? null} widgetSeen={st.widgetSeen} addSiteHref={`/console/${ws}/settings/sites/new`}
          installHref={`/console/${ws}/settings/sites/${first?.key ?? ""}/install`} testHref={first ? `${chatBaseUrl()}/w/${ws}/${first.key}` : null} inviteHref={`/console/${ws}/settings/members`} importRow={<InboxImportRow />} />
      </section>
    );
  }
  const sq = siteId ? await siteQuiet(ctx, siteId) : null;
  if (sq?.never && sq.key) return <SiteQuiet ctx={ctx} sq={sq as Quiet} />;
  const d = await inboxToday(ctx, siteId);
  const diff = d.newToday - d.newYesterday;
  const need = d.needReply > 0;
  const rows = need ? d.waitingGrouped : d.done;
  return (
    <section className="q-conv" aria-label={E(L, "label")}>
      <div className="td">
        <div className="td-h"><h2>{E(L, "today")}</h2><span>{d.date} · {d.siteName ?? t(L, "console.inbox.allWidgets")}</span></div>
        <div className="td-stats">
          <div className="td-stat"><small>{E(L, "statNew")}</small><b>{d.newToday}</b><em>{diff > 0 ? E(L, "newMore", { n: diff }) : diff < 0 ? E(L, "newLess", { n: -diff }) : E(L, "newSame")}</em></div>
          <div className={`td-stat${need ? " hot" : ""}`}><small>{E(L, "statNeed")}</small><b>{d.needReply}</b><em>{need ? E(L, "needUnassigned", { n: d.needReplyUnassigned }) : E(L, "needNone")}</em></div>
          <div className="td-stat"><small>{E(L, "statAvg")}</small><b>{d.avgFirstMs === null ? "-" : minutesOf(d.avgFirstMs, L)}</b><em>{d.avgFirstYesterdayMs === null ? E(L, "avgPrevNone") : E(L, "avgPrev", { v: minutesOf(d.avgFirstYesterdayMs, L) })}</em></div>
        </div>
        {rows.length > 0 && (
          <div className="td-sec">
            <h3>{E(L, need ? "waitingTitle" : "doneTitle")} <Link href={need ? href({ f: "all", s: "open", r: "need", w: siteId ?? undefined, c: undefined }) : href({ f: "all", s: "closed", c: undefined })}>{E(L, need ? "waitingAll" : "doneAll")}</Link></h3>
            {rows.map((r) => "kind" in r
              ? <GroupRow key={`g:${r.form_id}`} r={r} L={L} ws={ws} href={href({ f: "all", s: "open", r: "need", w: siteId ?? undefined, c: undefined })} />
              : <Row key={r.id} r={r} L={L} tz={d.tz} ok={!need} href={href({ c: r.id })} />)}
          </div>
        )}
      </div>
    </section>
  );
}

type Quiet = Awaited<ReturnType<typeof siteQuiet>> & { key: string; name: string };
const Arrow = () => <Icon name="chevronRight" />;

// 고른 사이트에 문의가 한 번도 없을 때 오른쪽 칸(시안 ConsoleInboxQuiet): 이 사이트의 점검 단계. 첫 문의가 들어오면 오늘 현황으로 바뀐다
function SiteQuiet({ ctx, sq }: { ctx: Ctx; sq: Quiet }) {
  const L = ctx.locale, base = `/console/${ctx.workspace.slug}/settings/sites/${sq.key}`, sbase = `/console/${ctx.workspace.slug}/settings/s/${sq.key}`;
  const seen = sq.widgetSeenAt ? new Intl.DateTimeFormat(L === "en" ? "en-US" : "ko-KR", { timeZone: workspaceTz(ctx), month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(sq.widgetSeenAt)) : null;
  const steps = [
    { done: !!seen, title: E(L, "stepWidget"), sub: seen ? E(L, "quietSeen", { at: seen }) : E(L, "stepWidgetSub"), act: <Link className="q-btn outline" href={`${base}/install`}>{E(L, "stepWidgetBtn")}</Link> },
    { done: false, title: E(L, "stepTest"), sub: E(L, "quietTestSub"), act: <a className="q-btn outline" href={`${chatBaseUrl()}/w/${ctx.workspace.slug}/${sq.key}`} target="_blank" rel="noreferrer">{E(L, "stepTestBtn")}</a> },
    { done: !sq.introInherited, title: E(L, "quietIntro"), sub: E(L, sq.introInherited ? "quietIntroInherited" : "quietIntroOwn"), act: <Link className="q-btn outline" href={`${sbase}/conversation`}>{E(L, "quietIntroBtn")}</Link> },
    { done: !sq.themeInherited, title: E(L, "quietTheme"), sub: E(L, sq.themeInherited ? "quietThemeSub" : "quietThemeOwn"), act: <Link className="q-btn outline" href={`${sbase}/design`}>{E(L, "quietThemeBtn")}</Link> },
  ];
  const help = [
    { icon: "copy", title: E(L, "quietCode"), sub: E(L, "stepWidgetSub"), href: `${base}/install` },
    { icon: "chevronRight", title: E(L, "quietDomain"), sub: E(L, "quietDomainSub"), href: base },
  ] as const;
  return (
    <section className="q-conv" aria-label={E(L, "label")}>
      <div className="td">
        <div className="td-h"><h2>{sq.name}</h2><span>{E(L, "quietHead")}</span></div>
        <p className="td-lead">{E(L, "quietLead")}</p>
        <ol className="td-steps">
          {steps.map((s, i) => (
            <li key={i} className={s.done ? "done" : undefined}>
              <span className="td-n">{s.done ? <Icon name="check" /> : i + 1}</span>
              <span><b>{s.title}</b><small>{s.sub}</small></span>
              {s.done ? <span className="td-ok">{i === 0 ? E(L, "quietConfirmed") : E(L, "stepDone")}</span> : s.act}
            </li>
          ))}
        </ol>
        <div className="td-sec">
          <h3>{E(L, "quietHelp")}</h3>
          {help.map((h) => (
            <Link key={h.href} className="td-row" href={h.href}>
              <span className="av" aria-hidden="true" style={{ background: "var(--q-primary-soft)", color: "var(--q-primary)" }}><Icon name={h.icon} /></span>
              <span><b>{h.title}</b><small>{h.sub}</small></span>
              <Arrow />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
