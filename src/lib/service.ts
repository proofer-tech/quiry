import "server-only";
import { randomBytes } from "node:crypto";
import { db, type Contact, type Conversation, type Message } from "./db";
import { sendReplyMail } from "./mail";

const VISITOR_ACTIVE_MS = 60_000; // 이 안에 위젯이 폴링했으면 창이 열려 있다고 본다
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 8;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const must = <T>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export const newToken = () => randomBytes(24).toString("hex");

// ---- 방문자 ----

export async function getOrCreateVisitor(token: string | null): Promise<Contact> {
  if (token && /^[a-f0-9]{48}$/.test(token)) {
    const found = must(await db().from("contacts").select("*").eq("visitor_token", token).maybeSingle()) as Contact | null;
    if (found) return found;
  }
  return must(await db().from("contacts").insert({ visitor_token: newToken() }).select("*").single()) as Contact;
}

export async function findVisitor(token: string): Promise<Contact | null> {
  if (!/^[a-f0-9]{48}$/.test(token)) return null;
  return must(await db().from("contacts").select("*").eq("visitor_token", token).maybeSingle()) as Contact | null;
}

export async function identifyVisitor(contact: Contact, u: { id?: string; email?: string; name?: string }) {
  const patch: Record<string, string> = {};
  if (u.id) patch.external_id = String(u.id).slice(0, 200);
  if (u.email && isEmail(u.email)) patch.email = u.email.trim().slice(0, 200);
  if (u.name) patch.name = String(u.name).trim().slice(0, 100);
  if (!Object.keys(patch).length) return contact;
  return must(await db().from("contacts").update(patch).eq("id", contact.id).select("*").single()) as Contact;
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

type Thread = { conversation: Conversation | null; messages: Message[]; contact: Contact };

export async function threadForVisitor(contact: Contact): Promise<Thread> {
  await db().from("contacts").update({ last_seen_at: new Date().toISOString() }).eq("id", contact.id);
  const conv = must(
    await db().from("conversations").select("*").eq("contact_id", contact.id).eq("source", "quiry")
      .order("last_message_at", { ascending: false }).limit(1).maybeSingle(),
  ) as Conversation | null;
  return { contact, conversation: conv, messages: conv ? await messagesOf(conv.id) : [] };
}

export async function threadForPublicToken(publicToken: string): Promise<Thread> {
  const conv = must(await db().from("conversations").select("*").eq("public_token", publicToken).maybeSingle()) as Conversation | null;
  if (!conv) throw new ApiError(404, "대화를 찾을 수 없습니다");
  const contact = must(await db().from("contacts").select("*").eq("id", conv.contact_id).single()) as Contact;
  await db().from("contacts").update({ last_seen_at: new Date().toISOString() }).eq("id", contact.id);
  return { contact, conversation: conv, messages: await messagesOf(conv.id) };
}

export async function messagesOf(conversationId: string): Promise<Message[]> {
  return must(await db().from("messages").select("*").eq("conversation_id", conversationId).order("created_at")) as Message[];
}

export async function postVisitorMessage(
  contact: Contact,
  input: { body: string; site?: string | null; spot?: string | null; pageUrl?: string | null; conversation?: Conversation | null },
): Promise<Thread> {
  const body = input.body.trim();
  if (!body) throw new ApiError(400, "내용을 입력해 주세요");
  if (body.length > 4000) throw new ApiError(400, "4000자 이내로 입력해 주세요");
  if (!contact.email) throw new ApiError(400, "답변 받을 이메일이 필요합니다");

  const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
  const recent = await db().from("messages").select("id, conversations!inner(contact_id)", { count: "exact", head: true })
    .eq("conversations.contact_id", contact.id).eq("sender", "contact").gte("created_at", since);
  if ((recent.count ?? 0) >= RATE_MAX) throw new ApiError(429, "잠시 후 다시 보내 주세요");

  let conv = input.conversation ?? null;
  if (!conv) {
    const site = input.site ? await validSite(input.site) : null;
    conv = must(await db().from("conversations").insert({
      contact_id: contact.id,
      site,
      spot: input.spot?.slice(0, 60) ?? null,
      page_url: input.pageUrl?.slice(0, 500) ?? null,
    }).select("*").single()) as Conversation;
  }
  const now = new Date().toISOString();
  must(await db().from("messages").insert({ conversation_id: conv.id, sender: "contact", body }).select("id").single());
  must(await db().from("conversations").update({ status: "open", unread: true, last_message_at: now }).eq("id", conv.id).select("id").single());
  return threadForPublicToken(conv.public_token);
}

async function validSite(key: string) {
  const r = await db().from("sites").select("key").eq("key", key).maybeSingle();
  return r.data ? key : null;
}

// ---- 운영자 (관리 페이지, MCP 공용) ----

export type ConversationRow = Conversation & { contact: Pick<Contact, "id" | "email" | "name"> | null; last_body: string | null };

export async function listConversations(opts: { status?: "open" | "closed" | "all"; site?: string; limit?: number; unreadOnly?: boolean; since?: string } = {}) {
  let q = db().from("conversations").select("*, contact:contacts(id,email,name)")
    .order("unread", { ascending: false }).order("last_message_at", { ascending: false }).limit(opts.limit ?? 100);
  if (opts.status && opts.status !== "all") q = q.eq("status", opts.status);
  if (opts.site) q = q.eq("site", opts.site);
  if (opts.unreadOnly) q = q.eq("unread", true);
  if (opts.since) q = q.gte("last_message_at", opts.since);
  const rows = must(await q) as (Conversation & { contact: ConversationRow["contact"] })[];
  if (!rows.length) return [] as ConversationRow[];
  const last = must(await db().rpc("last_messages", { conv_ids: rows.map((r) => r.id) })) as { conversation_id: string; body: string }[];
  const map = new Map(last.map((l) => [l.conversation_id, l.body]));
  return rows.map((r) => ({ ...r, last_body: map.get(r.id) ?? null }));
}

export async function unreadCount() {
  const r = await db().from("conversations").select("id", { count: "exact", head: true }).eq("unread", true);
  return r.count ?? 0;
}

export async function getConversation(id: string) {
  const conv = must(await db().from("conversations").select("*").eq("id", id).maybeSingle()) as Conversation | null;
  if (!conv) throw new ApiError(404, "대화를 찾을 수 없습니다");
  const contact = must(await db().from("contacts").select("*").eq("id", conv.contact_id).single()) as Contact;
  return { conversation: conv, contact, messages: await messagesOf(conv.id) };
}

export async function markRead(id: string) {
  await db().from("conversations").update({ unread: false }).eq("id", id);
}

export async function setStatus(id: string, status: "open" | "closed") {
  must(await db().from("conversations").update({ status, unread: false }).eq("id", id).select("id").single());
}

export async function replyAsOperator(id: string, body: string, operatorEmail: string) {
  const text = body.trim();
  if (!text) throw new ApiError(400, "내용이 비어 있습니다");
  const { conversation, contact } = await getConversation(id);
  const msg = must(await db().from("messages").insert({
    conversation_id: id, sender: "operator", operator_email: operatorEmail, body: text,
  }).select("*").single()) as Message;
  await db().from("conversations").update({ unread: false, last_message_at: msg.created_at }).eq("id", id);

  const active = contact.last_seen_at && Date.now() - new Date(contact.last_seen_at).getTime() < VISITOR_ACTIVE_MS;
  let mailed = false;
  if (!active && contact.email) {
    await sendReplyMail({ to: contact.email, name: contact.name, body: text, publicToken: conversation.public_token });
    await db().from("messages").update({ emailed_at: new Date().toISOString() }).eq("id", msg.id);
    mailed = true;
  }
  return { message: msg, mailed };
}

export async function searchContacts(query: string, limit = 20) {
  const q = query.replace(/[%,()]/g, " ").trim();
  return must(await db().from("contacts").select("id,email,name,mobile,external_id,source,created_at")
    .or(`email.ilike.%${q}%,name.ilike.%${q}%`).limit(limit)) as Partial<Contact>[];
}
