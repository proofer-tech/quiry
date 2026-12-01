import "server-only";
import { db, must } from "./db";
import { removeTree } from "./attachment-rules";
import { RETENTION } from "./legal";
import { purgeProcessingLog } from "./processing-log";

// 개인정보 권리 기능의 서버 로직: 고객 삭제, 워크스페이스 삭제, 계정 탈퇴, 내보내기, 자동 파기.
// 지운 내용은 남기지 않고 deletion_log 에 누가, 언제, 몇 건인지만 남긴다.
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
export type Counts = Record<string, number>;
const add = (c: Counts, k: string, n: number) => { if (n) c[k] = (c[k] ?? 0) + n; };

export async function logDeletion(kind: "workspace" | "account" | "contact" | "purge", workspaceId: string | null, actor: string | null, counts: Counts) {
  must(await db().from("deletion_log").insert({ kind, workspace_id: workspaceId, actor_account_id: actor, counts }).select("id"));
}

// 100개씩 끊어 .in() 으로 지우고 지운 개수를 센다(주소 길이 한도)
async function delIn(table: string, col: string, ids: string[]): Promise<number> {
  let n = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const r = await db().from(table).delete({ count: "exact" }).in(col, ids.slice(i, i + 100));
    if (r.error) throw new Error(`${table}: ${r.error.message}`);
    n += r.count ?? 0;
  }
  return n;
}
async function idsIn(table: string, col: string, ids: string[], pick = "id"): Promise<Record<string, string>[]> {
  const out: Record<string, string>[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const r = must(await db().from(table).select(pick).in(col, ids.slice(i, i + 100)).limit(10000)) as unknown as Record<string, string>[];
    out.push(...r);
  }
  return out;
}

// 고객(합쳐진 옛 고객 포함)의 연락처, 기기, 대화, 메시지, 알림 기록을 지운다
export async function deleteContactData(wsId: string, contactId: string): Promise<Counts> {
  const c: Counts = {};
  const merged = must(await db().from("contacts").select("id").eq("workspace_id", wsId).eq("merged_into", contactId)) as { id: string }[];
  const cids = [contactId, ...merged.map((m) => m.id)];
  const convs = (await idsIn("conversations", "contact_id", cids)).map((r) => r.id);
  const notifs = (await idsIn("notifications", "conversation_id", convs)).map((r) => r.id);
  const devs = (await idsIn("devices", "contact_id", cids)).map((r) => r.id);
  const msgs = await idsIn("messages", "conversation_id", convs, "id,event_id");
  const events = [...new Set([...msgs.map((m) => m.event_id).filter(Boolean)])];
  // 첨부 파일: 대화마다 <ws>/<대화> 접두어 아래를 지운다. DB 행보다 먼저 지워 실패하면 행이 남아 다시 시도할 수 있다
  for (const cv of convs) add(c, "attachment_files", await removeAttachmentFolder(`${wsId}/${cv}`));
  add(c, "deliveries", await delIn("deliveries", "notification_id", notifs));
  add(c, "notifications", await delIn("notifications", "id", notifs));
  add(c, "verification_codes", await delIn("verification_codes", "device_id", devs));
  add(c, "messages", await delIn("messages", "conversation_id", convs));
  add(c, "events", await delIn("events", "id", events) + await delIn("events", "aggregate_id", [...cids, ...convs]));
  add(c, "conversations", await delIn("conversations", "id", convs));
  add(c, "contact_identities", await delIn("contact_identities", "contact_id", cids));
  add(c, "devices", await delIn("devices", "id", devs));
  add(c, "contacts", await delIn("contacts", "id", cids));
  return c;
}

async function countOf(table: string, wsId: string) {
  const r = await db().from(table).select("id", { count: "exact", head: true }).eq("workspace_id", wsId);
  return r.count ?? 0;
}

async function removeFolder(bucket: string, folder: string): Promise<number> {
  let n = 0;
  for (;;) {
    const l = await db().storage.from(bucket).list(folder, { limit: 1000 });
    const files = (l.data ?? []).filter((f) => f.id);
    if (!files.length) return n;
    const r = await db().storage.from(bucket).remove(files.map((f) => `${folder}/${f.name}`));
    if (r.error) throw new Error(`storage ${bucket}: ${r.error.message}`);
    n += files.length;
  }
}

const removeAttachmentFolder = (folder: string) => removeTree({
  list: async (f) => { const r = await db().storage.from("attachments").list(f, { limit: 1000 }); if (r.error) throw new Error(`storage attachments: ${r.error.message}`); return r.data ?? []; },
  remove: async (paths) => { const r = await db().storage.from("attachments").remove(paths); if (r.error) throw new Error(`storage attachments: ${r.error.message}`); },
}, folder);

// 워크스페이스와 딸린 모든 데이터, 저장소 파일(branding)을 지운다. 하위 행은 외래 키 cascade 에 맡기고,
// 막히면(23503) 고객 단위로 먼저 지운 뒤 한 번 더 시도한다.
export async function deleteWorkspaceData(wsId: string, actor: string | null): Promise<Counts> {
  const c: Counts = {};
  for (const t of ["contacts", "conversations", "messages", "memberships", "widgets"]) add(c, t, await countOf(t, wsId));
  add(c, "branding_files", await removeFolder("branding", wsId));
  add(c, "attachment_files", await removeAttachmentFolder(wsId));
  let r = await db().from("workspaces").delete().eq("id", wsId);
  if (r.error && (r.error as { code?: string }).code === "23503") {
    const all = must(await db().from("contacts").select("id").eq("workspace_id", wsId).is("merged_into", null).limit(100000)) as { id: string }[];
    for (const x of all) await deleteContactData(wsId, x.id);
    r = await db().from("workspaces").delete().eq("id", wsId);
  }
  if (r.error) throw new Error(`workspaces: ${r.error.message}`);
  await logDeletion("workspace", wsId, actor, c);
  return c;
}

// 소유한 워크스페이스(삭제 예약된 것 제외)가 있으면 이름을 돌려주고 아무것도 하지 않는다
async function liveOwned(accountId: string) {
  return must(await db().from("workspaces").select("slug,name").eq("owner_account_id", accountId).is("deleted_at", null)) as { slug: string; name: string }[];
}

// 탈퇴 예약(soft delete): deleted_at 을 찍고 로그인 차단(ban), API 토큰 폐기, 푸시 끄기, 멤버십 비활성. 30일 뒤 runPurge 가 purgeAccount 로 지운다.
export async function withdrawAccount(accountId: string): Promise<{ blocked: { slug: string; name: string }[] } | { counts: Counts }> {
  const owned = await liveOwned(accountId);
  if (owned.length) return { blocked: owned };
  const now = new Date().toISOString();
  const c: Counts = {};
  const n = (k: string, r: { data: unknown[] | null; error: { message: string } | null }) => { if (r.error) throw new Error(`${k}: ${r.error.message}`); add(c, k, r.data?.length ?? 0); };
  n("accounts", await db().from("accounts").update({ deleted_at: now }).eq("id", accountId).is("deleted_at", null).select("id"));
  n("api_tokens_revoked", await db().from("api_tokens").update({ revoked_at: now }).eq("created_by", accountId).is("revoked_at", null).select("id"));
  n("oauth_tokens_revoked", await db().from("oauth_tokens").update({ revoked_at: now }).eq("account_id", accountId).is("revoked_at", null).select("id"));
  n("subscriptions_off", await db().from("subscriptions").update({ enabled: false }).eq("account_id", accountId).eq("enabled", true).select("id"));
  n("memberships_inactive", await db().from("memberships").update({ status: "withdrawn" }).eq("account_id", accountId).eq("status", "active").select("account_id"));
  // 로그인 차단: ban 이 걸리면 새 로그인과 토큰 갱신이 거절된다. 열려 있는 세션은 currentUser 가 deleted_at 으로 거른다
  const b = await db().auth.admin.updateUserById(accountId, { ban_duration: "876000h" });
  if (b.error && !/not.?found/i.test(b.error.message)) throw new Error(`auth: ${b.error.message}`);
  await logDeletion("account", null, accountId, { ...c, scheduled: 1 });
  return { counts: c };
}

// 운영자가 30일 안에 되돌린다(scripts/restore-account.ts)
export async function restoreAccount(accountId: string) {
  must(await db().from("accounts").update({ deleted_at: null }).eq("id", accountId).select("id"));
  must(await db().from("memberships").update({ status: "active" }).eq("account_id", accountId).eq("status", "withdrawn").select("account_id"));
  const b = await db().auth.admin.updateUserById(accountId, { ban_duration: "none" });
  if (b.error) throw new Error(`auth: ${b.error.message}`);
}

// 30일 지난 탈퇴 예약 계정을 실제로 지운다(예전 withdrawAccount 의 hard 경로)
export async function purgeAccount(accountId: string): Promise<Counts> {
  const c: Counts = {};
  const cnt = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>, k: string) => {
    const r = await q; if (r.error) throw new Error(`${k}: ${r.error.message}`); add(c, k, r.count ?? 0);
  };
  // 대화 기록의 작성자와 담당자는 비워 둔다(화면은 탈퇴한 멤버로 보인다)
  await cnt(db().from("messages").update({ sender_account_id: null }, { count: "exact" }).eq("sender_account_id", accountId), "messages_unlinked");
  await cnt(db().from("conversations").update({ assignee_account_id: null }, { count: "exact" }).eq("assignee_account_id", accountId), "conversations_unlinked");
  await cnt(db().from("notifications").update({ recipient_account_id: null }, { count: "exact" }).eq("recipient_account_id", accountId), "notifications_unlinked");
  await cnt(db().from("invitations").update({ invited_by: null }, { count: "exact" }).eq("invited_by", accountId), "invitations_unlinked");
  for (const [t, col] of [["subscriptions", "account_id"], ["api_tokens", "created_by"], ["saved_searches", "account_id"], ["membership_groups", "account_id"], ["memberships", "account_id"]] as const) {
    await cnt(db().from(t).delete({ count: "exact" }).eq(col, accountId), t);
  }
  add(c, "avatar_files", await removeFolder("avatars", accountId));
  await cnt(db().from("accounts").delete({ count: "exact" }).eq("id", accountId), "accounts");
  const au = await db().auth.admin.deleteUser(accountId);
  if (au.error && !/not.?found/i.test(au.error.message)) throw new Error(`auth: ${au.error.message}`);
  await logDeletion("account", null, accountId, c);
  return c;
}

// ---- 내보내기 ----
async function pageAll(table: string, wsId: string, order = "id"): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const r = must(await db().from(table).select("*").eq("workspace_id", wsId).order(order).range(from, from + 999)) as Record<string, unknown>[];
    out.push(...r);
    if (r.length < 1000) return out;
  }
}

// ponytail: 전부 메모리에 올린다. 메시지가 수십만 건이 되면 스트리밍으로 바꾼다.
export async function exportWorkspace(wsId: string) {
  const [contacts, identities, conversations, messages] = await Promise.all([
    pageAll("contacts", wsId), pageAll("contact_identities", wsId, "contact_id"), pageAll("conversations", wsId), pageAll("messages", wsId),
  ]);
  return { contacts, identities, conversations, messages };
}

const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (s && "=+-@\t\r".includes(s[0])) s = "'" + s; // 엑셀 수식으로 읽히지 않게
  return ['"', ",", "\n", "\r"].some((ch) => s.includes(ch)) ? `"${s.replaceAll('"', '""')}"` : s;
};
export function contactsCsv(x: Awaited<ReturnType<typeof exportWorkspace>>): string {
  const by = new Map<string, { email: string[]; phone: string[] }>();
  for (const i of x.identities) {
    const e = by.get(String(i.contact_id)) ?? { email: [], phone: [] };
    (i.kind === "email" ? e.email : e.phone).push(String(i.value));
    by.set(String(i.contact_id), e);
  }
  const head = ["id", "name", "email", "phone", "external_id", "created_at", "last_seen_at", "memo"];
  const rows = x.contacts.map((c) => {
    const e = by.get(String(c.id));
    return [c.id, c.name, e?.email.join(" "), e?.phone.join(" "), c.external_id, c.created_at, c.last_seen_at, c.memo].map(csvCell).join(",");
  });
  return "﻿" + [head.join(","), ...rows].join("\r\n") + "\r\n";
}

// ---- 자동 파기(하루 한 번) ----
export async function runPurge(): Promise<{ counts: Counts; errors: string[] }> {
  const counts: Counts = {}, errors: string[] = [];
  const step = async (name: string, f: () => Promise<number>) => { try { add(counts, name, await f()); } catch (e) { errors.push(`${name}: ${(e as Error).message}`); } };
  const del = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => { const r = await q; if (r.error) throw new Error(r.error.message); return r.count ?? 0; };

  await step("verification_codes", async () =>
    await del(db().from("verification_codes").delete({ count: "exact" }).not("consumed_at", "is", null)) +
    await del(db().from("verification_codes").delete({ count: "exact" }).lt("expires_at", new Date().toISOString())));
  await step("push_subscriptions", () => del(db().from("subscriptions").delete({ count: "exact" }).eq("enabled", false).lt("disabled_at", ago(RETENTION.pushDisabledDays))));
  await step("invitations", () => del(db().from("invitations").delete({ count: "exact" }).lt("expires_at", ago(RETENTION.inviteExpiredDays))));
  await step("notifications", async () => {
    let n = 0;
    const until = Date.now() + 30_000;
    while (Date.now() < until) {
      const ids = (must(await db().from("notifications").select("id").lt("created_at", ago(RETENTION.notificationDays)).limit(500)) as { id: string }[]).map((r) => r.id);
      if (!ids.length) break;
      add(counts, "deliveries", await delIn("deliveries", "notification_id", ids));
      n += await delIn("notifications", "id", ids);
    }
    return n;
  });
  const due = must(await db().from("workspaces").select("id").lt("deleted_at", ago(RETENTION.workspaceGraceDays))) as { id: string }[];
  for (const w of due) {
    try { await deleteWorkspaceData(w.id, null); add(counts, "workspaces", 1); } catch (e) { errors.push(`workspace ${w.id}: ${(e as Error).message}`); }
  }
  const dueAcc = must(await db().from("accounts").select("id").lt("deleted_at", ago(RETENTION.accountGraceDays))) as { id: string }[];
  for (const a of dueAcc) {
    try { await purgeAccount(a.id); add(counts, "accounts", 1); } catch (e) { errors.push(`account ${a.id}: ${(e as Error).message}`); }
  }
  await step("processing_log", purgeProcessingLog);
  await logDeletion("purge", null, null, counts);
  return { counts, errors };
}
