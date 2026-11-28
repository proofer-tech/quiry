import Link from "next/link";
import { requireAccount } from "@/lib/console-auth";
import {
  canReadAll, canReadAny, conversationDetail, counts, listConversations, membersOf, widgetsOf, type Filter, type Status,
} from "@/lib/console-data";
import { fmtShort } from "@/components/console/fmt";
import ConversationView from "@/components/console/ConversationView";
import ContactPanel from "@/components/console/ContactPanel";

export const dynamic = "force-dynamic";

const FILTERS: [Filter, string][] = [["mine", "내 담당"], ["all", "전체"], ["unassigned", "담당자 없음"], ["unread", "안 읽음"]];
const STATUSES: [Status, string][] = [["open", "진행 중"], ["snoozed", "보류"], ["closed", "종료"]];

type SP = { f?: string; s?: string; w?: string; c?: string; q?: string };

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

  const [rows, cnt, widgets, members, detail] = await Promise.all([
    listConversations(ctx, { filter, status, widget: sp.w ?? null, q: sp.q ?? null }),
    counts(ctx),
    widgetsOf(ctx),
    membersOf(ctx),
    sp.c ? conversationDetail(ctx, sp.c) : Promise.resolve(null),
  ]);
  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name ?? members.find((m) => m.id === id)?.email ?? null;

  if (!canReadAny(ctx)) {
    return <div className="qc-empty-page">대화를 볼 권한이 없습니다. 관리자에게 권한 그룹을 요청해 주세요.</div>;
  }

  return (
    <div className="qc-inbox">
      <aside className="qc-filters">
        <h1 className="qc-h">수신함</h1>
        <div className="qc-filter-group">
          {FILTERS.filter(([k]) => all || k === "mine" || k === "unread").map(([k, label]) => (
            <Link key={k} href={href({ f: k, c: undefined })} className={`qc-filter${filter === k ? " on" : ""}`}>
              <span>{label}</span><span className="n">{cnt[k] || ""}</span>
            </Link>
          ))}
        </div>
        <div className="qc-filter-title">위젯</div>
        <div className="qc-filter-group">
          <Link href={href({ w: undefined, c: undefined })} className={`qc-filter${!sp.w ? " on" : ""}`}><span>모든 위젯</span></Link>
          {widgets.map((w) => (
            <Link key={w.id} href={href({ w: w.id, c: undefined })} className={`qc-filter${sp.w === w.id ? " on" : ""}`}><span>{w.name}</span></Link>
          ))}
        </div>
      </aside>

      <section className="qc-list">
        <div className="qc-list-head">
          <div className="qc-tabs">
            {STATUSES.map(([k, label]) => <Link key={k} href={href({ s: k, c: undefined })} className={`qc-tab${status === k ? " on" : ""}`}>{label}</Link>)}
          </div>
          <form action={base} className="qc-search">
            <input type="hidden" name="f" value={filter} /><input type="hidden" name="s" value={status} />
            {sp.w && <input type="hidden" name="w" value={sp.w} />}
            <input className="qc-input sm" name="q" defaultValue={sp.q ?? ""} placeholder="고객, 내용 검색" />
          </form>
        </div>
        <div className="qc-list-body">
          {rows.length === 0 && <p className="qc-empty">대화가 없습니다</p>}
          {rows.map((r) => (
            <Link key={r.id} href={href({ c: r.id })} className={`qc-row${sp.c === r.id ? " on" : ""}${r.operator_unread_count > 0 ? " unread" : ""}`}>
              <span className="av">{r.contact_label.slice(0, 1).toUpperCase()}</span>
              <span className="who">{r.contact_label}</span>
              <span className="when">{fmtShort(r.last_message_at)}</span>
              <span className="pv">{r.last_message_sender === "operator" ? "나: " : ""}{r.last_message_preview ?? ""}</span>
              <span className="meta">
                {r.widget_key && <span className="qc-tag">{r.widget_key}</span>}
                {r.source === "channeltalk" && <span className="qc-tag">채널톡 이관</span>}
                {r.assignee_account_id ? <span className="qc-tag soft">{nameOf(r.assignee_account_id) ?? "담당자"}</span> : <span className="qc-tag warn">담당자 없음</span>}
                {r.operator_unread_count > 0 && <span className="qc-count">{r.operator_unread_count}</span>}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {detail ? (
        <>
          <ConversationView
            ws={ws}
            detail={detail}
            members={members}
            me={ctx.account.id}
            perms={{ reply: ctx.can("conversation.reply"), note: ctx.can("conversation.note"), assign: ctx.can("conversation.assign"), status: ctx.can("conversation.status") }}
          />
          {detail.contact && (
            <ContactPanel ws={ws} contact={detail.contact} currentConversation={detail.conversation.id}
              canEdit={ctx.can("contact.edit")} canPii={ctx.can("contact.pii.read")} inboxHref={(c) => href({ c })} />
          )}
        </>
      ) : (
        <div className="qc-empty-page">{sp.c ? "대화를 찾을 수 없거나 볼 권한이 없습니다" : "왼쪽에서 대화를 고르세요"}</div>
      )}
    </div>
  );
}
