import { signAvatar } from "./avatar-sign";
import "server-only";
import { db, must, rpc } from "./db";
import type { ConsoleCtx } from "./console-auth";
import { maskIdentity } from "./identity";
import { t, type Locale } from "./i18n";

// 콘솔 조회. 쓰기는 하지 않는다(쓰기는 /api/console 의 명령 함수 호출).

export type Filter = "mine" | "all" | "unassigned" | "unread";
export type Status = "open" | "snoozed" | "closed";

export type ConvRow = {
  id: string; status: Status; contact_id: string; widget_id: string | null; assignee_account_id: string | null;
  last_message_at: string; last_message_preview: string | null; last_message_sender: string | null;
  operator_unread_count: number; snoozed_until: string | null; source: string;
  contact_label: string; widget_key: string | null;
};

export type Identity = { kind: string; value: string; verified_at: string | null; display: string };

export function canReadAll(ctx: ConsoleCtx) { return ctx.can("conversation.read.all"); }
export function canReadAny(ctx: ConsoleCtx) { return ctx.can("conversation.read.all") || ctx.can("conversation.read.assigned"); }

export async function identitiesOf(ctx: ConsoleCtx, contactIds: string[]) {
  if (!contactIds.length) return new Map<string, Identity[]>();
  const rows = must(await db().from("contact_identities").select("contact_id,kind,value,verified_at").in("contact_id", contactIds)) as
    { contact_id: string; kind: string; value: string; verified_at: string | null }[];
  const pii = ctx.can("contact.pii.read");
  const map = new Map<string, Identity[]>();
  for (const r of rows) {
    const list = map.get(r.contact_id) ?? [];
    list.push({ kind: r.kind, value: pii ? r.value : "", verified_at: r.verified_at, display: pii ? r.value : maskIdentity(r.kind, r.value) });
    map.set(r.contact_id, list);
  }
  return map;
}

export function labelOf(name: string | null, ids: Identity[] | undefined, locale: Locale = "ko") {
  if (name) return name;
  const e = ids?.find((i) => i.kind === "email") ?? ids?.[0];
  return e ? e.display : t(locale, "console.common.unnamedCustomer");
}

export type WidgetRow = {
  id: string; key: string; name: string; favicon: string | null;
  allowed_origins: string[]; favicon_origin: string | null; favicon_fetched_at: string | null;
};
export async function widgetsOf(ctx: ConsoleCtx) {
  return must(await db().from("widgets").select("id,key,name,favicon,allowed_origins,favicon_origin,favicon_fetched_at").eq("workspace_id", ctx.workspace.id).order("key")) as WidgetRow[];
}

export async function membersOf(ctx: ConsoleCtx) {
  const rows = must(await db().from("memberships").select("account_id,status,accounts(id,email,name,avatar_url,avatar_animal,avatar_color)")
    .eq("workspace_id", ctx.workspace.id).eq("status", "active")) as unknown as { accounts: { id: string; email: string; name: string | null; avatar_url: string | null; avatar_animal: string | null; avatar_color: string | null } }[];
  return Promise.all(rows.map((r) => r.accounts).filter(Boolean).map((a) => signAvatar(a)));
}

export async function listConversations(ctx: ConsoleCtx, o: { filter: Filter; status: Status; widget?: string | null; q?: string | null }) {
  if (!canReadAny(ctx)) return [] as ConvRow[];
  let q = db().from("conversations")
    .select("id,status,contact_id,widget_id,assignee_account_id,last_message_at,last_message_preview,last_message_sender,operator_unread_count,snoozed_until,source,contacts!inner(name,merged_into),widgets(key)")
    .eq("workspace_id", ctx.workspace.id).eq("status", o.status)
    .order("last_message_at", { ascending: false }).limit(100);
  if (!canReadAll(ctx) || o.filter === "mine") q = q.eq("assignee_account_id", ctx.account.id);
  if (o.filter === "unassigned") q = q.is("assignee_account_id", null);
  if (o.filter === "unread") q = q.gt("operator_unread_count", 0);
  if (o.widget) q = q.eq("widget_id", o.widget);
  const rows = must(await q) as unknown as (Omit<ConvRow, "contact_label" | "widget_key"> & { contacts: { name: string | null }; widgets: { key: string } | null })[];
  const ids = await identitiesOf(ctx, [...new Set(rows.map((r) => r.contact_id))]);
  let out = rows.map(({ contacts, widgets, ...r }) => ({ ...r, contact_label: labelOf(contacts?.name ?? null, ids.get(r.contact_id), ctx.locale), widget_key: widgets?.key ?? null }));
  if (o.q) { const s = o.q.toLowerCase(); out = out.filter((r) => r.contact_label.toLowerCase().includes(s) || (r.last_message_preview ?? "").toLowerCase().includes(s)); }
  return out;
}

export async function counts(ctx: ConsoleCtx) {
  const base = () => db().from("conversations").select("id", { count: "exact", head: true }).eq("workspace_id", ctx.workspace.id).eq("status", "open");
  const all = canReadAll(ctx);
  const [mine, every, unassigned, unread] = await Promise.all([
    base().eq("assignee_account_id", ctx.account.id),
    all ? base() : Promise.resolve({ count: 0 }),
    all ? base().is("assignee_account_id", null) : Promise.resolve({ count: 0 }),
    (all ? base() : base().eq("assignee_account_id", ctx.account.id)).gt("operator_unread_count", 0),
  ]);
  // 위젯별 진행 중 문의 수(내 범위 안에서)
  let wq = db().from("conversations").select("widget_id").eq("workspace_id", ctx.workspace.id).eq("status", "open").limit(5000);
  if (!all) wq = wq.eq("assignee_account_id", ctx.account.id);
  const byWidget: Record<string, number> = {};
  for (const r of must(await wq) as { widget_id: string | null }[]) if (r.widget_id) byWidget[r.widget_id] = (byWidget[r.widget_id] ?? 0) + 1;
  return { mine: mine.count ?? 0, all: every.count ?? 0, unassigned: unassigned.count ?? 0, unread: unread.count ?? 0, byWidget };
}

export async function conversationDetail(ctx: ConsoleCtx, id: string) {
  const c = must(await db().from("conversations").select("*").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    (ConvRow & { page_url: string | null; spot: string | null; created_at: string; has_full_history: boolean; contact_last_read_at: string | null }) | null;
  if (!c) return null;
  if (!canReadAll(ctx) && !(ctx.can("conversation.read.assigned") && c.assignee_account_id === ctx.account.id)) return null;
  const messages = must(await db().from("messages").select("id,sender_type,sender_account_id,kind,body,created_at")
    .eq("conversation_id", id).order("created_at")) as { id: string; sender_type: string; sender_account_id: string | null; kind: string; body: string; created_at: string }[];
  const contact = await contactDetail(ctx, c.contact_id);
  const viewers = must(await db().from("operator_presence").select("account_id,last_seen_at").eq("conversation_id", id)
    .gt("last_seen_at", new Date(Date.now() - 45_000).toISOString())) as { account_id: string }[];
  return { conversation: c, messages, contact, viewers: viewers.map((v) => v.account_id), notices: await contactNotices(id) };
}

// 이 대화에서 고객에게 실제로 나간 답변 알림(전송 완료된 것만). 대화 기록에 "이메일 알림 보냄"으로 보인다.
async function contactNotices(conversationId: string) {
  const r = await db().from("notifications").select("id,deliveries(status,sent_at,channel_adapters(kind))")
    .eq("conversation_id", conversationId).eq("audience", "contact").order("created_at");
  if (r.error) return [] as { sent_at: string; kind: string }[];
  const rows = (r.data ?? []) as unknown as { deliveries: { status: string; sent_at: string | null; channel_adapters: { kind: string } | null }[] }[];
  return rows.flatMap((n) => n.deliveries.filter((d) => d.status === "sent" && d.sent_at).map((d) => ({ sent_at: d.sent_at!, kind: d.channel_adapters?.kind ?? "email" })));
}

export async function contactDetail(ctx: ConsoleCtx, contactId: string) {
  const c = must(await db().from("contacts").select("id,name,memo,external_id,last_seen_at,created_at,merged_into,source")
    .eq("id", contactId).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    { id: string; name: string | null; memo: string | null; external_id: string | null; last_seen_at: string | null; created_at: string; merged_into: string | null; source: string } | null;
  if (!c) return null;
  const ids = (await identitiesOf(ctx, [c.id])).get(c.id) ?? [];
  const devices = must(await db().from("devices").select("id,user_agent,last_active_at,panel_open,created_at").eq("contact_id", c.id)
    .order("last_active_at", { ascending: false, nullsFirst: false }).limit(10)) as { id: string; user_agent: string | null; last_active_at: string | null; panel_open: boolean }[];
  let convQ = db().from("conversations").select("id,status,last_message_at,last_message_preview,assignee_account_id").eq("contact_id", c.id)
    .order("last_message_at", { ascending: false }).limit(50);
  if (!canReadAll(ctx)) convQ = convQ.eq("assignee_account_id", ctx.account.id);
  const conversations = canReadAny(ctx) ? (must(await convQ) as { id: string; status: string; last_message_at: string; last_message_preview: string | null }[]) : [];
  return { ...c, label: labelOf(c.name, ids, ctx.locale), identities: ids, devices, conversations };
}

export async function listContacts(ctx: ConsoleCtx, q?: string | null) {
  let query = db().from("contacts").select("id,name,last_seen_at,created_at,source").eq("workspace_id", ctx.workspace.id)
    .is("merged_into", null).order("last_seen_at", { ascending: false, nullsFirst: false }).limit(200);
  let matchIds: string[] | null = null;
  if (q && q.trim()) {
    const s = q.trim().toLowerCase().replace(/[%,()]/g, "");
    const byIdent = ctx.can("contact.pii.read")
      ? (must(await db().from("contact_identities").select("contact_id").eq("workspace_id", ctx.workspace.id).ilike("value", `%${s}%`).limit(200)) as { contact_id: string }[]).map((r) => r.contact_id)
      : [];
    const byName = (must(await db().from("contacts").select("id").eq("workspace_id", ctx.workspace.id).ilike("name", `%${s}%`).limit(200)) as { id: string }[]).map((r) => r.id);
    matchIds = [...new Set([...byIdent, ...byName])];
    if (!matchIds.length) return [];
    query = query.in("id", matchIds);
  }
  const rows = must(await query) as { id: string; name: string | null; last_seen_at: string | null; created_at: string; source: string }[];
  const ids = await identitiesOf(ctx, rows.map((r) => r.id));
  const convCounts = rows.length
    ? (must(await db().from("conversations").select("contact_id").in("contact_id", rows.map((r) => r.id))) as { contact_id: string }[])
    : [];
  const cc = new Map<string, number>();
  convCounts.forEach((r) => cc.set(r.contact_id, (cc.get(r.contact_id) ?? 0) + 1));
  return rows.map((r) => ({ ...r, label: labelOf(r.name, ids.get(r.id), ctx.locale), identities: ids.get(r.id) ?? [], conversation_count: cc.get(r.id) ?? 0 }));
}

export async function mergeCandidates(ctx: ConsoleCtx, contactId: string) {
  const rows = await rpc<{ contact_id: string; name: string | null; kind: string; value: string; last_seen_at: string | null }[]>("c_merge_candidates", { p_contact: contactId });
  const pii = ctx.can("contact.pii.read");
  return rows.map((r) => ({ ...r, value: pii ? r.value : maskIdentity(r.kind, r.value) }));
}

export async function timeline(ctx: ConsoleCtx, contactId: string) {
  if (!canReadAny(ctx)) return [];
  let cq = db().from("conversations").select("id,status,created_at").eq("contact_id", contactId).eq("workspace_id", ctx.workspace.id);
  if (!canReadAll(ctx)) cq = cq.eq("assignee_account_id", ctx.account.id);
  const convs = must(await cq) as { id: string; status: string; created_at: string }[];
  if (!convs.length) return [];
  const msgs = must(await db().from("messages").select("id,conversation_id,sender_type,sender_account_id,kind,body,created_at")
    .in("conversation_id", convs.map((c) => c.id)).order("created_at").limit(1000)) as
    { id: string; conversation_id: string; sender_type: string; sender_account_id: string | null; kind: string; body: string; created_at: string }[];
  return msgs;
}

export async function unreadTotal(ctx: ConsoleCtx) {
  let q = db().from("conversations").select("id", { count: "exact", head: true }).eq("workspace_id", ctx.workspace.id).neq("status", "closed").gt("operator_unread_count", 0);
  if (!canReadAll(ctx)) q = q.eq("assignee_account_id", ctx.account.id);
  return (await q).count ?? 0;
}
