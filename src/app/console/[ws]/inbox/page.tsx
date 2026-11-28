import { Suspense } from "react";
import Link from "next/link";
import { after } from "next/server";
import { firstConcreteOrigin, refreshFavicon } from "@/lib/favicon";
import { requireAccount } from "@/lib/console-auth";
import { t, tn } from "@/lib/i18n";
import {
  canReadAll, canReadAny, conversationDetail, counts, listConversations, membersOf, widgetsOf, type Filter, type Status,
} from "@/lib/console-data";
import { fmtShort, initial } from "@/components/console/fmt";
import Icon from "@/components/console/Icon";
import SiteIcon from "@/components/console/SiteIcon";
import ConversationView from "@/components/console/ConversationView";
import ContactPanel from "@/components/console/ContactPanel";
import { InboxSkeleton } from "@/components/console/Skeleton";

export const dynamic = "force-dynamic";

const FILTERS: [Filter, string][] = [["mine", "console.inbox.filter.mine"], ["all", "common.all"], ["unassigned", "console.common.unassigned"], ["unread", "console.inbox.filter.unread"]];
const STATUSES: [Status, string][] = [["open", "console.common.status.open"], ["snoozed", "console.common.status.snoozed"], ["closed", "console.common.status.closed"]];

type SP = { f?: string; s?: string; w?: string; c?: string; q?: string };

// 받은 문의함: 필터 열 / 목록 / 대화 / 고객 패널(채널톡 데스크 배치)
export default async function Inbox({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<SP> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}/inbox`);
  const all = canReadAll(ctx);
  const filter: Filter = (FILTERS.some(([k]) => k === sp.f) ? sp.f : all ? "all" : "mine") as Filter;
  const status: Status = (STATUSES.some(([k]) => k === sp.s) ? sp.s : "open") as Status;
  const base = `/console/${ws}/inbox`;
  const href = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    const m = { f: filter, s: status, w: sp.w, q: sp.q, c: sp.c, ...o };
    Object.entries(m).forEach(([k, v]) => { if (v) p.set(k, v); });
    return `${base}?${p.toString()}`;
  };

  if (!canReadAny(ctx)) {
    return <div className="q-card q-shell"><div className="q-empty-page">{t(ctx.locale, "console.inbox.noPermission")}</div></div>;
  }

  // 필터, 탭, 검색, 문의 선택은 주소만 바꾸므로 key 로 경계를 새로 열어 스켈레톤이 다시 뜬다
  return (
    <Suspense key={JSON.stringify([filter, status, sp.w, sp.c, sp.q])} fallback={<InboxSkeleton locale={ctx.locale} filters={FILTERS.filter(([k]) => all || k === "mine" || k === "unread").map(([, l]) => t(ctx.locale, l))} />}>
      <InboxBody ctx={ctx} ws={ws} sp={sp} filter={filter} status={status} all={all} base={base} href={href} />
    </Suspense>
  );
}

type Ctx = Awaited<ReturnType<typeof requireAccount>>;
async function InboxBody({ ctx, ws, sp, filter, status, all, base, href }: { ctx: Ctx; ws: string; sp: SP; filter: Filter; status: Status; all: boolean; base: string; href: (o: Partial<SP>) => string }) {
  const [rows, cnt, widgets, members, detail] = await Promise.all([
    listConversations(ctx, { filter, status, widget: sp.w ?? null, q: sp.q ?? null }),
    counts(ctx),
    widgetsOf(ctx),
    membersOf(ctx),
    sp.c ? conversationDetail(ctx, sp.c) : Promise.resolve(null),
  ]);
  // 파비콘이 없거나 오래된 위젯은 응답 뒤에 받아 둔다(다음 화면부터 보인다)
  after(async () => {
    for (const w of widgets) {
      const o = firstConcreteOrigin(w.allowed_origins ?? []);
      if (o) await refreshFavicon(w, o);
    }
  });
  const L = ctx.locale;
  const nameOf = (id: string | null) => { const m = members.find((x) => x.id === id); return m?.name ?? m?.email ?? null; };

  return (
    <div className="q-inbox">
      <div className="q-card main">
        <aside className="q-side" aria-label={t(L, "console.inbox.filtersLabel")}>
          <h1>{t(L, "console.inbox.title")}</h1>
          <div className="q-side-group">
            {FILTERS.filter(([k]) => all || k === "mine" || k === "unread").map(([k, label]) => (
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
        </aside>

        <section className="q-list" aria-label={t(L, "console.inbox.listLabel")}>
          <div className="q-list-head">
            <nav className="q-tabs fill" aria-label={t(L, "console.inbox.statusLabel")}>
              {STATUSES.map(([k, key]) => { const label = t(L, key); return <Link key={k} href={href({ s: k, c: undefined })} className="q-tab" aria-current={status === k ? "page" : undefined}>{status === k && rows.length ? <span className="q-num">{label} {rows.length}</span> : label}</Link>; })}
            </nav>
            <form action={base} role="search">
              <input type="hidden" name="f" value={filter} /><input type="hidden" name="s" value={status} />
              {sp.w && <input type="hidden" name="w" value={sp.w} />}
              <label className="q-search">
                <Icon name="search" />
                <span className="sr-only">{t(L, "common.search")}</span>
                <input name="q" defaultValue={sp.q ?? ""} placeholder={t(L, "console.inbox.searchPlaceholder")} />
              </label>
            </form>
          </div>
          <div className="q-list-body">
            {rows.length === 0 && <p className="q-empty">{sp.q ? t(L, "console.inbox.noResults") : t(L, "console.common.noConversations")}</p>}
            {rows.map((r) => {
              const unread = r.operator_unread_count > 0;
              const assignee = r.assignee_account_id ? nameOf(r.assignee_account_id) ?? t(L, "console.common.assignee") : t(L, "console.common.unassigned");
              return (
                <Link key={r.id} href={href({ c: r.id })} className={`q-item${unread ? " unread" : ""}`} aria-current={sp.c === r.id ? "true" : undefined}>
                  <span className="q-av" aria-hidden="true">{initial(r.contact_label)}</span>
                  <span className="q-item-body">
                    <span className="q-item-top">
                      <span className="who">{r.contact_label}</span>
                      {r.widget_key && <span className="src">{r.widget_key}</span>}
                      <span className="when">{fmtShort(r.last_message_at, L)}</span>
                    </span>
                    <span className="q-item-pv">
                      <span>{r.last_message_sender === "operator" ? t(L, "console.inbox.previewMe", { preview: r.last_message_preview ?? "" }) : r.last_message_preview ?? ""}</span>
                      {unread && <span className="q-dot" aria-label={tn(L, "console.inbox.unreadCount", r.operator_unread_count)} />}
                    </span>
                    <span className="q-item-meta">{r.source === "channeltalk" ? t(L, "console.inbox.metaMigrated", { assignee }) : assignee}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {detail ? (
          <ConversationView
            ws={ws}
            locale={L}
            detail={detail}
            members={members}
            me={ctx.account.id}
            perms={{ reply: ctx.can("conversation.reply"), note: ctx.can("conversation.note"), assign: ctx.can("conversation.assign"), status: ctx.can("conversation.status") }}
          />
        ) : (
          <div className="q-empty-page">{sp.c ? t(L, "console.inbox.notFound") : t(L, "console.inbox.selectConversation")}</div>
        )}
      </div>

      {detail?.contact && (
        <div className="q-card q-panel-card">
          <ContactPanel locale={L} ws={ws} contact={detail.contact} currentConversation={detail.conversation.id}
            conversation={{ widget: detail.conversation.widget_key ?? widgets.find((w) => w.id === detail.conversation.widget_id)?.name ?? null, page: detail.conversation.page_url, startedAt: detail.conversation.created_at, assignee: nameOf(detail.conversation.assignee_account_id) }}
            canEdit={ctx.can("contact.edit")} canPii={ctx.can("contact.pii.read")} inboxHref={(c) => href({ c })} />
        </div>
      )}
    </div>
  );
}
