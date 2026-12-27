import "server-only";
import { db, must, parts, readIn } from "./db";
import { HttpError } from "./widget";
import { buildDrawer, buildInbox, buildNewSheet, type CustomerSessionLike, type InboxConv, type InboxSite } from "./customer-core";

const CONV_COLS = "id,workspace_id,widget_id,status,last_message_at,last_message_preview,last_message_sender,contact_unread_count";
const SITE_COLS = "id,workspace_id,key,page_slug,name,display_name,favicon_url,favicon_origin,show_in_app,business_hours";

// 이 계정의 문의 전부: 확인한 이메일 전부로 남긴 연락처와 로그인 때 합친 연락처의 문의(사이트와 워크스페이스를 가로지른다)
export async function loadAccount(s: CustomerSessionLike) {
  const emails = (must(await db().from("customer_emails").select("email").eq("account_id", s.accountId)) as { email: string }[]).map((e) => e.email);
  const merged = (must(await db().from("customer_contacts").select("contact_id").eq("account_id", s.accountId)) as { contact_id: string }[]).map((r) => r.contact_id);
  const byMail = emails.length ? (must(await db().from("contact_identities").select("contact_id").eq("kind", "email").in("value", emails)) as { contact_id: string }[]).map((r) => r.contact_id) : [];
  const ids = [...new Set([...merged, ...byMail])];
  if (!ids.length) return { convs: [] as InboxConv[], sites: [] as InboxSite[] };
  // ponytail: 최근 500건만. 한 고객의 문의가 그보다 많아지면 커서 페이지로 바꾼다
  const convs: InboxConv[] = [];
  for (const p of parts(ids)) convs.push(...must(await db().from("conversations").select(CONV_COLS).in("contact_id", p).order("last_message_at", { ascending: false }).limit(500)) as InboxConv[]);
  convs.sort((a, b) => Date.parse(b.last_message_at) - Date.parse(a.last_message_at)).splice(500);
  // 잠긴 워크스페이스(Free 1개만 남김)의 문의와 서비스는 앱에서 뺀다
  const wsIds = [...new Set(convs.map((c) => c.workspace_id))];
  const locked = new Set((await readIn<{ id: string }>(wsIds, (p) => db().from("workspaces").select("id").in("id", p).not("locked_at", "is", null), ["id"])).map((w) => w.id));
  if (locked.size) convs.splice(0, convs.length, ...convs.filter((c) => !locked.has(c.workspace_id)));
  const wids = [...new Set(convs.map((c) => c.widget_id).filter(Boolean))];
  const sites = (await readIn<InboxSite & { favicon_origin: string | null }>(wids as string[], (p) => db().from("widgets").select(SITE_COLS).in("id", p), ["id"])).map(({ favicon_origin, ...w }) => ({ ...w, favicon_url: w.favicon_url || (favicon_origin ? `/api/favicon/${w.id}` : null) }));
  return { convs, sites };
}

export async function inbox(s: CustomerSessionLike, o: { site?: string | null; view?: string | null }) {
  const { convs, sites } = await loadAccount(s);
  return buildInbox(convs, sites, o);
}
export async function drawer(s: CustomerSessionLike) {
  const { convs, sites } = await loadAccount(s);
  return buildDrawer(convs, sites);
}

// 마지막으로 본 문의. 내 문의가 아니거나 표시를 끈 사이트의 문의는 기록하지 않는다
export async function setLastSeen(s: CustomerSessionLike, convId: string) {
  const { convs, sites } = await loadAccount(s);
  if (!buildInbox(convs, sites).some((c) => c.id === convId)) throw new HttpError(404, "conversation_not_found");
  must(await db().from("customer_last_seen").upsert({ account_id: s.accountId, conversation_id: convId, updated_at: new Date().toISOString() }).select("account_id").single());
}
export async function getLastSeen(s: CustomerSessionLike) {
  const r = must(await db().from("customer_last_seen").select("conversation_id").eq("account_id", s.accountId).maybeSingle()) as { conversation_id: string | null } | null;
  return r?.conversation_id ?? null;
}

// 새 문의 시트용: 대화 생성 시각과 대화별 마지막 고객 메시지 시각을 더 읽어 서비스별 마지막 문의 시각을 구한다
export async function newSheet(s: CustomerSessionLike) {
  const { convs, sites } = await loadAccount(s);
  if (!convs.length) return [];
  const ids = convs.map((c) => c.id);
  const created = new Map((await readIn<{ id: string; created_at: string }>(ids, (p) => db().from("conversations").select("id,created_at").in("id", p), ["id"])).map((r) => [r.id, r.created_at]));
  // ponytail: 고객 메시지를 끝까지 읽는다. 한 고객의 메시지가 수만 건이 되면 conversations 에 마지막 고객 메시지 시각 열을 둔다
  const msgs = await readIn<{ conversation_id: string; created_at: string }>(ids, (p) => db().from("messages").select("conversation_id,created_at").in("conversation_id", p).eq("sender_type", "contact").order("created_at", { ascending: false }), ["id"]);
  const lastMsg = new Map<string, string>();
  for (const m of msgs) if (!lastMsg.has(m.conversation_id)) lastMsg.set(m.conversation_id, m.created_at);
  return buildNewSheet(convs, sites, created, lastMsg);
}
