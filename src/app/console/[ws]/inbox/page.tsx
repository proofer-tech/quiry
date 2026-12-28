import { cache, Suspense } from "react";
import Link from "next/link";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { firstConcreteOrigin, refreshFavicon } from "@/lib/favicon";
import { requireAccount } from "@/lib/console-auth";
import { consoleCtx, namedTitle } from "@/lib/console-title";
import type { Metadata } from "next";
import { t, tn } from "@/lib/i18n";
import {
  canReadAll, canReadAny, conversationDetail, counts, listConversations, lockedCount, creditLockedCount, membersOf, widgetsOf, type Filter, type Status,
} from "@/lib/console-data";
import { fmtShort, initial } from "@/components/console/fmt";
import ContactLink from "@/components/console/ContactLink";
import Avatar from "@/components/console/Avatar";
import PartnerDialog from "@/components/console/PartnerDialog";
import { loadCreditRates } from "@/lib/credit-rates";
import CreditLockDialog from "@/components/console/CreditLockDialog";
import FormBadge from "@/components/console/FormBadge";
import Icon from "@/components/console/Icon";
import type { AvatarStackItem } from "@/components/AvatarStack";
import FormGroup from "@/components/console/FormGroup";
import { groupFormConversations } from "@/lib/form-group";
import SiteIcon from "@/components/console/SiteIcon";
import LegalNotice from "@/components/console/LegalNotice";
import TypingPreview from "@/components/console/TypingPreview";
import ConversationView from "@/components/console/ConversationView";
import InstallNotice from "@/components/console/InstallNotice";
import InboxFilter from "@/components/console/InboxFilter";
import { advancedCount, inboxParams, parseInbox, type InboxQuery } from "@/lib/inbox-filter";
import { ListEmpty, RightPanel } from "./Empty";
import { InboxImportHost } from "./InboxImport";
import { importConversationText } from "@/lib/import-props";
import CmpInboxPanel from "@/components/lead/CmpInboxPanel";
import { ContactPanelSkeleton, ConversationSkeleton, InboxListSkeleton, Late, SideSkeleton } from "@/components/console/Skeleton";

export const dynamic = "force-dynamic";

const FILTERS: [Filter, string][] = [["mine", "console.inbox.filter.mine"], ["all", "common.all"], ["unassigned", "console.common.unassigned"], ["unread", "console.inbox.filter.unread"]];
const STATUSES: [Status, string][] = [["open", "console.common.status.open"], ["snoozed", "console.common.status.snoozed"], ["closed", "console.common.status.closed"]];

type SP = { lock?: string; f?: string; s?: string; w?: string; c?: string; q?: string; panel?: string; to?: string; in?: string; r?: string; a?: string; dk?: string; dp?: string; df?: string; dt?: string; un?: string; at?: string; ai?: string; nt?: string; im?: string };

// 제목: '받은 문의', 대화를 열면 '받은 문의: {고객 이름}'(대화 조회는 화면과 같은 캐시를 쓴다)
export async function generateMetadata({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<SP> }): Promise<Metadata> {
  const [{ ws }, sp] = await Promise.all([params, searchParams]);
  return namedTitle(ws, `/console/${ws}/inbox`, "console.inbox.title", async (ctx) => {
    if (!sp.c) return null;
    const d = await detailC(ctx, sp.c);
    return d && d !== "locked" && d !== "credit_locked" ? d.contact?.label : null;
  });
}

// 받은 문의함: 필터 열 / 목록 / 대화 / 고객 패널(채널톡 데스크 배치)
export default async function Inbox({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<SP> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await consoleCtx(ws, `/console/${ws}/inbox`);
  // 알림 메일 링크는 받는 계정 id(to)를 달고 온다: 다른 계정이면 목록과 대화를 렌더하지 않는다
  if (sp.to && sp.to !== ctx.account.id) {
    const next = `${`/console/${ws}/inbox`}?${new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString()}`;
    return (
      <div className="q-card q-shell"><div className="q-empty-page">
        <p>{t(ctx.locale, "console.inbox.wrongAccount")}</p>
        <form action="/auth/logout" method="post"><input type="hidden" name="next" value={next} /><button className="q-btn outline">{t(ctx.locale, "console.inbox.wrongAccountAction")}</button></form>
      </div></div>
    );
  }
  const all = canReadAll(ctx);
  const filter: Filter = (FILTERS.some(([k]) => k === sp.f) ? sp.f : all ? "all" : "mine") as Filter;
  const adv = parseInbox(sp);
  // 상태 탭은 하나만 고른 상태를 가리키고, 여럿을 고른 상태(상세 필터)에서는 어느 탭도 켜지 않는다
  const status: Status = adv.statuses[0] ?? "open";
  const advKey = JSON.stringify(adv);
  const base = `/console/${ws}/inbox`;
  const href = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    const m = { ...inboxParams(adv), f: filter, s: adv.statuses.join() || "open", c: sp.c, panel: undefined, ...o };
    Object.entries(m).forEach(([k, v]) => { if (v) p.set(k, v); });
    return `${base}?${p.toString()}`;
  };

  if (!canReadAny(ctx)) {
    return <div className="q-card q-shell"><div className="q-empty-page">{t(ctx.locale, "console.inbox.noPermission")}</div></div>;
  }

  const L = ctx.locale;
  const filters = FILTERS.filter(([k]) => all || k === "mine" || k === "unread");
  // 링크마다 바뀐 부분만 경계를 새로 연다: 필터 열은 유지, 목록은 필터·탭·위젯·검색, 대화와 고객 패널은 선택한 문의(c)
  // 좁은 화면의 화면 상태는 주소가 정한다: c 없음 = list, c = conv, c + panel=contact = info
 // 잠긴 대화 주소로 들어오면 대화를 그리지 않고 목록으로 보내며 팝업을 띄운다(안내 팝업은 잠긴 것을 열려 할 때만)
  if (sp.c) {
    const d = await detailC(ctx, sp.c);
    if (d === "locked") redirect(href({ c: undefined, lock: "1" }));
    if (d === "credit_locked") redirect(href({ c: undefined, lock: "credit" }));
  }
  // 지난 대화 가져오기: 권한 없는 멤버와 잠긴 워크스페이스에는 여는 줄이 없다
  const canImport = ctx.can("workspace.settings") && !ctx.workspace.locked_at && !ctx.workspace.deleted_at;
  const view = !sp.c ? "list" : sp.panel === "contact" ? "info" : "conv";
  const listKey = JSON.stringify([filter, advKey]);
  return (
    <InboxImportHost ws={ws} labels={canImport ? importConversationText(L) : null}>
    <div className="q-inbox-wrap">
      <LegalNotice ctx={ctx} />
    <div className="q-inbox" data-view={view}>
      <div className="q-card main">
        <Suspense fallback={<SideSkeleton locale={L} filters={filters.map(([, l]) => t(L, l))} />}>
          <Side ctx={ctx} sp={sp} filter={filter} filters={filters} href={href} />
        </Suspense>
        <section className="q-list" aria-label={t(L, "console.inbox.listLabel")}>
          <div className="q-list-head">
            <nav className="q-tabs fill" aria-label={t(L, "console.inbox.statusLabel")}>
              {STATUSES.map(([k, key]) => (
                <Link key={k} href={href({ s: k, c: undefined })} className="q-tab" aria-current={adv.statuses.length <= 1 && status === k ? "page" : undefined}>
                  {adv.statuses.length <= 1 && status === k ? <Suspense key={listKey} fallback={t(L, key)}><TabCount ctx={ctx} filter={filter} status={status} label={t(L, key)} adv={advKey} /></Suspense> : t(L, key)}
                </Link>
              ))}
            </nav>
            <form action={base} role="search">
              <input type="hidden" name="f" value={filter} />
              {Object.entries({ ...inboxParams({ ...adv, q: "x" }), s: adv.statuses.join() || "open" }).filter(([k]) => k !== "q").map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <label className="q-search">
                <Icon name="search" />
                <span className="sr-only">{t(L, "common.search")}</span>
                <input key={sp.q ?? ""} name="q" defaultValue={sp.q ?? ""} placeholder={t(L, "console.inbox.searchPlaceholder")} />
              </label>
              <Suspense fallback={<InboxFilter locale={L} ws={ws} view={filter} query={adv} sites={[]} members={[]} me={ctx.account.id} />}>
                <FilterButton ctx={ctx} ws={ws} filter={filter} adv={adv} />
              </Suspense>
            </form>
            <InstallNotice ws={ws} locale={L} vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
          </div>
          <Suspense key={listKey} fallback={<Late><InboxListSkeleton locale={L} /></Late>}>
            <List ctx={ctx} sp={sp} filter={filter} status={status} adv={advKey} href={href} />
          </Suspense>
        </section>
        <Suspense key={`${sp.c ?? ""}|${sp.w ?? ""}`} fallback={sp.c ? <Late><ConversationSkeleton locale={L} /></Late> : null}>
          <Conversation ctx={ctx} ws={ws} sp={sp} href={href} />
        </Suspense>
      </div>
      {sp.c && (
        <Suspense key={sp.c} fallback={<Late><div className="q-card q-panel-card"><ContactPanelSkeleton locale={L} /></div></Late>}>
          <Panel ctx={ctx} ws={ws} sp={sp} href={href} />
        </Suspense>
      )}
    </div>
    {sp.lock === "credit" && <CreditLockDialog locale={L} ws={ws} n={await creditLockedCount(ctx.workspace.id)} rates={await loadCreditRates()} closeHref={href({ lock: undefined })} />}
    {sp.lock && sp.lock !== "credit" && <PartnerDialog locale={L} kind="contacts" n={await lockedCount(ctx.workspace.id)} note="inbox" closeHref={href({})} />}
    </div>
    </InboxImportHost>
  );
}

// 1199 이하에서만 보이는 고객 정보 머리: 서랍은 X, 767 이하 전체 화면은 뒤로 버튼(둘 다 대화로 돌아가는 같은 주소)
function DrawerHead({ L, to }: { L: Ctx["locale"]; to: string }) {
  return (
    <div className="q-drawer-head">
      <Link href={to} className="q-back" aria-label={t(L, "console.conversation.back")}><Icon name="chevronLeft" /></Link>
      <h2>{t(L, "console.common.customerDetails")}</h2>
      <Link href={to} className="q-btn outline icon q-drawer-x" aria-label={t(L, "common.close")}><Icon name="x" /></Link>
    </div>
  );
}

type Ctx = Awaited<ReturnType<typeof requireAccount>>;
type Href = (o: Partial<SP>) => string;
// 한 요청 안에서 여러 경계가 같은 조회를 나눠 쓴다
const rowsOf = cache((ctx: Ctx, filter: Filter, status: Status, adv: string) => listConversations(ctx, { filter, status, adv: JSON.parse(adv) as InboxQuery }));
const widgetsC = cache(widgetsOf);
const membersC = cache(membersOf);
const detailC = cache(conversationDetail);
const nameIn = (members: Awaited<ReturnType<typeof membersOf>>) => (id: string | null) => { const m = members.find((x) => x.id === id); return m?.name ?? m?.email ?? null; };

async function FilterButton({ ctx, ws, filter, adv }: { ctx: Ctx; ws: string; filter: Filter; adv: InboxQuery }) {
  const [widgets, members] = await Promise.all([widgetsC(ctx), membersC(ctx)]);
  return <InboxFilter locale={ctx.locale} ws={ws} view={filter} query={adv} sites={widgets.map((w) => ({ id: w.id, name: w.name }))} members={members.map((m) => ({ id: m.id, name: m.name, email: m.email }))} me={ctx.account.id} />;
}

async function Side({ ctx, sp, filter, filters, href }: { ctx: Ctx; sp: SP; filter: Filter; filters: [Filter, string][]; href: Href }) {
  const [cnt, widgets] = await Promise.all([counts(ctx, { widget: sp.w ?? null, filter }), widgetsC(ctx)]);
  // 파비콘이 없거나 오래된 위젯은 응답 뒤에 받아 둔다(다음 화면부터 보인다)
  after(async () => {
    for (const w of widgets) {
      const o = firstConcreteOrigin(w.allowed_origins ?? []);
      if (o) await refreshFavicon(w, o);
    }
  });
  const L = ctx.locale;
  return (
    <aside className="q-side" aria-label={t(L, "console.inbox.filtersLabel")}>
      <h1>{t(L, "console.inbox.title")}</h1>
      <div className="q-side-scroll">
      <div className="q-side-group">
        {filters.map(([k, label]) => (
          <Link key={k} href={href({ f: k, c: undefined })} className="q-nav-item" aria-current={filter === k ? "page" : undefined}>
            <span>{t(L, label)}</span>{cnt[k] ? <span className="n">{cnt[k]}</span> : null}
          </Link>
        ))}
      </div>
      {widgets.length > 0 && <>
        <div className="q-side-label">{t(L, "console.inbox.widgetsLabel")}</div>
        <div className="q-side-group">
          <Link href={href({ w: undefined, c: undefined })} className="q-nav-item" aria-current={!sp.w ? "page" : undefined}><span className="q-fav all" aria-hidden="true"><Icon name="inbox" /></span><span>{t(L, "console.inbox.allWidgets")}</span></Link>
          {widgets.map((w) => (
            <Link key={w.id} href={href({ w: w.id, c: undefined })} className="q-nav-item" aria-current={sp.w === w.id ? "page" : undefined}>
              <SiteIcon src={w.favicon} name={w.name} /><span>{w.name}</span>{cnt.byWidget[w.id] ? <span className="n">{cnt.byWidget[w.id]}</span> : null}
            </Link>
          ))}
        </div>
      </>}
      </div>
    </aside>
  );
}

async function TabCount({ ctx, filter, status, label, adv }: { ctx: Ctx; filter: Filter; status: Status; label: string; adv: string }) {
  const rows = await rowsOf(ctx, filter, status, adv);
  return <span className="q-num">{label} {status === "open" ? rows.filter((r) => !r.form_id || r.started_at).length : rows.length}</span>;
}

async function List({ ctx, sp, filter, status, adv, href }: { ctx: Ctx; sp: SP; filter: Filter; status: Status; adv: string; href: Href }) {
  const [rows, members, widgets] = await Promise.all([rowsOf(ctx, filter, status, adv), membersC(ctx), widgetsC(ctx)]);
  const L = ctx.locale;
  const nameOf = nameIn(members);
  const widgetName = (id: string) => widgets.find((x) => x.id === id)?.name ?? "";
  // 검색어와 상세 조건만 지운 주소(보기, 상태 탭, 사이트는 유지)
  const clearHref = `/console/${ctx.workspace.slug}/inbox?${new URLSearchParams({ f: filter, s: status, ...(sp.w ? { w: sp.w } : {}) }).toString()}`;
  // 설문 응답 묶음: 검색 중에는 묶지 않는다. 필터는 이미 rows 에 적용돼 있다
  const items = await groupFormConversations(ctx, rows, !!(JSON.parse(adv) as InboxQuery).q);
  // 묶음 안 응답 행은 담당자 줄이 없다(묶음 머리가 담당자를 보여 준다, 시안 ConsoleInboxFormGroupOpen)
  const renderRow = (r: (typeof rows)[number], inGroup = false) => {
        if (r.locked) return (
          <Link key={r.id} href={href({ lock: r.credit_locked ? "credit" : "1" })} className="q-item locked" aria-label={t(L, r.credit_locked ? "credit.lockedConvLabel" : "limit.lockedConvLabel")}>
            <span className="q-av lock" aria-hidden="true"><Icon name="lock" /></span>
            <span className="q-item-body">
              <span className="q-item-top"><span className="who">{t(L, "limit.lockedName")}</span>{r.import_id && <span className="q-imported">{t(L, "import.conv.badge")}</span>}{r.widget_key && <span className="src">{r.widget_key}</span>}<span className="when">{fmtShort(r.last_message_at, L)}</span></span>
              <span className="q-item-pv"><span>{t(L, r.credit_locked ? "credit.lockedConv" : "limit.lockedConv")}</span></span>
            </span>
          </Link>
        );
        const unread = r.operator_unread_count > 0;
        const assignee = r.assignee_account_id ? nameOf(r.assignee_account_id) ?? t(L, "console.common.assignee") : t(L, "console.common.unassigned");
        return (
          <div key={r.id} className={`q-item${unread ? " unread" : ""}`} aria-current={sp.c === r.id ? "true" : undefined}>
            {/* 행 전체는 대화 열기(겹친 링크), 이름만 고객 상세. 링크 안에 링크를 넣지 않는 구조 */}
            <Link prefetch={false} href={href({ c: r.id })} className="q-item-hit" aria-label={`${r.contact_label}${r.last_message_preview ? `, ${r.last_message_preview}` : ""}`} aria-current={sp.c === r.id ? "true" : undefined} />
            <Avatar who={r.contact_avatar} label={r.contact_label} size="" />
            <span className="q-item-body">
              <span className="q-item-top">
                <span className="who"><ContactLink ws={ctx.workspace.slug} id={r.contact_id} locale={L}>{r.contact_label}</ContactLink></span>
                {r.import_id && <span className="q-imported">{t(L, "import.conv.badge")}</span>}
                {r.form_id && <FormBadge ws={ctx.workspace.slug} formId={r.form_id} responseId={r.form_response_id} label={t(L, "console.inbox.formBadge")} />}
                {r.widget_key && <span className="src">{r.widget_key}</span>}
                <span className="when">{fmtShort(r.last_message_at, L)}</span>
              </span>
              <span className="q-item-pv">
                <TypingPreview conv={r.id} label={t(L, "console.chat.typingPreview")} text={r.last_message_sender === "operator" ? t(L, "console.inbox.previewMe", { preview: r.last_message_preview ?? "" }) : r.last_message_preview ?? ""} />
                {unread && <span className="q-dot" aria-label={tn(L, "console.inbox.unreadCount", r.operator_unread_count)} />}
              </span>
              {!inGroup && <span className="q-item-meta">{r.source === "channeltalk" ? t(L, "console.inbox.metaMigrated", { assignee }) : assignee}</span>}
            </span>
          </div>
        );
  };
  return (
    <div className="q-list-body">
      {rows.length === 0 && <ListEmpty ctx={ctx} site={sp.w ?? null} filter={filter} filterLabel={filter === "all" && sp.w ? widgetName(sp.w) : t(L, FILTERS.find(([k]) => k === filter)![1])} status={status} statusLabel={t(L, STATUSES.find(([k]) => k === status)![1])}
        q={sp.q ?? ""} hasAdv={advancedCount(JSON.parse(adv)) > 0} href={href} clearHref={clearHref} />}
      {items.map((it) => {
        if (it.kind === "row") return renderRow(it.row);
        const byId = new Map(rows.map((r) => [r.id, r]));
        const names = it.assignee_account_ids.map((id) => nameOf(id) ?? t(L, "console.common.assignee"));
        const stack = it.customers.filter((c) => c.avatar_animal).map((c) => ({ animal: c.avatar_animal!, color: (c.avatar_color ?? "sky") as AvatarStackItem["color"] }));
        return (
          <FormGroup key={`g:${it.form_id}`} ws={ctx.workspace.slug} locale={L} formId={it.form_id} title={it.form_title} count={it.count} unread={it.unread} when={fmtShort(it.latest_at, L)}
            assignee={names.length ? names.join(", ") : t(L, "console.common.unassigned")} avatars={stack.slice(0, 4)} avatarMore={Math.max(0, stack.length - 4)} ids={it.conversation_ids} canClose={ctx.can("conversation.status")}>
            {it.conversation_ids.slice(0, 100).flatMap((id) => { const r = byId.get(id); return r ? [renderRow(r, true)] : []; })}
          </FormGroup>
        );
      })}
    </div>
  );
}

async function Conversation({ ctx, ws, sp, href }: { ctx: Ctx; ws: string; sp: SP; href: Href }) {
  const L = ctx.locale;
  if (!sp.c) return <RightPanel ctx={ctx} href={href} siteId={sp.w ?? null} vapid={process.env.VAPID_PUBLIC_KEY ?? null} />;
  const [detail, members] = await Promise.all([detailC(ctx, sp.c), membersC(ctx)]);
  if (!detail || detail === "locked" || detail === "credit_locked") return <div className="q-empty-page">{t(L, "console.inbox.notFound")}</div>;
  return (
    <ConversationView
      ws={ws}
      locale={L}
      backHref={href({ c: undefined })}
      infoHref={href({ panel: "contact" })}
      detail={detail}
      members={members}
      me={ctx.account.id}
      perms={{ reply: ctx.can("conversation.reply"), note: ctx.can("conversation.note"), assign: ctx.can("conversation.assign"), status: ctx.can("conversation.status") }}
    />
  );
}

async function Panel({ ctx, ws, sp, href }: { ctx: Ctx; ws: string; sp: SP; href: Href }) {
  const [detail, members, widgets] = await Promise.all([detailC(ctx, sp.c!), membersC(ctx), widgetsC(ctx)]);
  if (!detail || detail === "locked" || detail === "credit_locked" || !detail.contact) return null;
  const nameOf = nameIn(members);
  return (
    <div className="q-card q-panel-card">
      <DrawerHead L={ctx.locale} to={href({})} />
      <CmpInboxPanel locale={ctx.locale} ws={ws} files={detail.messages.flatMap((m) => m.attachments ?? []).flatMap((a) => (a.type === "image" || a.type === "file") && a.url ? [{ type: a.type, path: a.path, name: a.name, size: a.size, mime: a.mime, url: a.url }] : [])} contact={detail.contact} currentConversation={detail.conversation.id}
        conversation={{ widget: detail.conversation.widget_key ?? widgets.find((w) => w.id === detail.conversation.widget_id)?.name ?? null, page: detail.conversation.page_url, startedAt: detail.conversation.created_at, assignee: nameOf(detail.conversation.assignee_account_id) }}
        canEdit={ctx.can("contact.edit")} canPii={ctx.can("contact.pii.read")} inboxHref={(c) => href({ c })} />
    </div>
  );
}
