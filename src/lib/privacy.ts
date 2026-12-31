import { purgeExpiredClaimables } from "./claimable-limits";
import "server-only";
import { fmtPhone } from "./identity";
import { db, must, readAll, rpc } from "./db";
import { removeTree } from "./attachment-rules";
import { RETENTION } from "./legal";
import { purgeProcessingLog } from "./processing-log";
import { zipPathOf, zipWriter } from "./zip";
import { t, type Locale } from "./i18n";
import { colLabel, IMPORT_COLS, toCsv } from "./import-csv";
import { purgeStalePlans } from "./import-store";
import * as lead from "./lead";
import { fieldValuesOf, listFieldDefs, tagsOf, type FieldDef } from "./lead";
import { deleteCardsOf } from "./payapp-card";

// 개인정보 권리 기능의 서버 로직: 고객 삭제, 워크스페이스 삭제, 계정 탈퇴, 내보내기, 자동 파기.
// 지운 내용은 남기지 않고 deletion_log 에 누가, 언제, 몇 건인지만 남긴다.
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
export type Counts = Record<string, number>;
export const add = (c: Counts, k: string, n: number) => { if (n) c[k] = (c[k] ?? 0) + n; };

export async function logDeletion(kind: "workspace" | "account" | "contact" | "purge", workspaceId: string | null, actor: string | null, counts: Counts) {
  must(await db().from("deletion_log").insert({ kind, workspace_id: workspaceId, actor_account_id: actor, counts }).select("id"));
}

// 100개씩 끊어 .in() 으로 지우고 지운 개수를 센다(주소 길이 한도)
export async function delIn(table: string, col: string, ids: string[]): Promise<number> {
  let n = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const r = await db().from(table).delete({ count: "exact" }).in(col, ids.slice(i, i + 100));
    if (r.error) throw new Error(`${table}: ${r.error.message}`);
    n += r.count ?? 0;
  }
  return n;
}
export async function idsIn(table: string, col: string, ids: string[], pick = "id"): Promise<Record<string, string>[]> {
  const out: Record<string, string>[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const r = await readAll<Record<string, string>>(() => db().from(table).select(pick).in(col, ids.slice(i, i + 100)), ["id"]);
    out.push(...r);
  }
  return out;
}

// 고객 삭제. 고객 데이터는 lead 가 지우고 삭제 이벤트(contact.deleted)로 알린다. 문의 쪽 정리는 handlers/conversation-purge.ts 가 받아 한다.
export const deleteContactData = (wsId: string, contactId: string): Promise<Counts> => lead.deleteContact(wsId, contactId);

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

export const removeAttachmentFolder = (folder: string) => removeTree({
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
  // 결제, 결제 동의, 취소 기록은 워크스페이스와 함께 지워지므로 5년 보관 표(payment_retention)로 먼저 옮긴다. 실패하면 지우지 않는다.
  const kept = await db().rpc("payment_retention_archive", { p_ws: wsId });
  if (kept.error) throw new Error(`payment_retention: ${kept.error.message}`);
  add(c, "payment_retention", (kept.data as number) ?? 0);
  let r = await db().from("workspaces").delete().eq("id", wsId);
  if (r.error && (r.error as { code?: string }).code === "23503") {
    const all = await readAll<{ id: string }>(() => db().from("contacts").select("id").eq("workspace_id", wsId).is("merged_into", null), ["id"]);
    for (const x of all) await deleteContactData(wsId, x.id);
    r = await db().from("workspaces").delete().eq("id", wsId);
  }
  if (r.error) throw new Error(`workspaces: ${r.error.message}`);
  await deleteCardsOf(wsId); // 카드 키는 삭제 트리거가 대기 표로 옮겨 두었다
  await logDeletion("workspace", wsId, actor, c);
  return c;
}

// 탈퇴 예약(soft delete): DB 명령 cmd_account_withdraw 가 deleted_at, 토큰 폐기, 푸시 끄기, 멤버십 비활성과
// 워크스페이스마다 member.withdrawn 이벤트와 처리 기록을 한 트랜잭션으로 처리한다. 소유한 워크스페이스가 있으면 아무것도 안 한다.
// 이어서 로그인 차단(ban)을 건다. 30일 뒤 runPurge 가 purgeAccount 로 지운다.
export async function withdrawAccount(accountId: string): Promise<{ blocked: { slug: string; name: string }[] } | { counts: Counts }> {
  const r = await rpc<{ blocked?: { slug: string; name: string }[]; counts?: Counts }>("cmd_account_withdraw", { p_account: accountId });
  if (r.blocked) return { blocked: r.blocked };
  const c = r.counts ?? {};
  // 로그인 차단: ban 이 걸리면 새 로그인과 토큰 갱신이 거절된다. 열려 있는 세션은 currentUser 가 deleted_at 으로 거른다
  const b = await db().auth.admin.updateUserById(accountId, { ban_duration: "876000h" });
  if (b.error && !/not.?found/i.test(b.error.message)) throw new Error(`auth: ${b.error.message}`);
  await logDeletion("account", null, accountId, { ...c, scheduled: 1 });
  return { counts: c };
}

// 운영자가 30일 안에 되돌린다(scripts/restore-account.ts). 워크스페이스마다 member.restored 가 남는다.
export async function restoreAccount(accountId: string) {
  await rpc("cmd_account_restore", { p_account: accountId });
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
  // 멤버십을 지우기 전에 속했던 워크스페이스마다 member.purged 를 남긴다(개수는 지금까지 비운 결과)
  await rpc("cmd_account_member_event", { p_account: accountId, p_type: "member.purged", p_status: null, p_payload: { counts: { ...c } } });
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
    let q = db().from(table).select("*").eq("workspace_id", wsId);
    if (table === "contacts") q = q.is("deleted_at", null); // 지운 고객은 내보내기에서 뺀다
    const r = must(await q.order(order).range(from, from + 999)) as Record<string, unknown>[];
    out.push(...r);
    if (r.length < 1000) return out;
  }
}

// 고객 CSV 용: 고객과 연락처만 읽는다(제한 없음, 1,000명이어도 약 0.2MB)
export async function exportContacts(wsId: string) {
  const [contacts, identities] = await Promise.all([pageAll("contacts", wsId), pageAll("contact_identities", wsId, "contact_id")]);
  const tf = await tagFieldMaps(wsId, contacts.map((c) => String(c.id)));
  // 고객별 사이트 이름(가져오기가 이름으로 찾는다). 이름이 없으면 표시 이름
  const ws = must(await db().from("widgets").select("id,name,display_name").eq("workspace_id", wsId)) as { id: string; name: string | null; display_name: string | null }[];
  const label = new Map(ws.map((w) => [w.id, (w.name?.trim() || w.display_name?.trim() || "")]));
  const sites = new Map<string, string[]>();
  const ids = contacts.map((c) => String(c.id));
  for (let i = 0; i < ids.length; i += 200) {
    const r = must(await db().from("contact_sites").select("contact_id,widget_id").eq("workspace_id", wsId).in("contact_id", ids.slice(i, i + 200))) as { contact_id: string; widget_id: string }[];
    for (const x of r) { const n = label.get(x.widget_id); if (n) sites.set(x.contact_id, [...(sites.get(x.contact_id) ?? []), n].sort()); }
  }
  return { contacts, identities, ...tf, sites };
}

// 고객들의 태그 이름, 추가 필드 값(필드 id 키)과 지금 필드 정의(순서대로). 지운 필드는 뺀다.
async function tagFieldMaps(wsId: string, ids: string[]) {
  const [defs, tg, vals] = await Promise.all([listFieldDefs(wsId), tagsOf(wsId, ids), fieldValuesOf(wsId, ids)]);
  return { defs, tags: new Map([...tg].map(([k, v]) => [k, v.map((x) => x.name)])), values: vals };
}

// 전체 JSON 의 고객 행에 tags(이름), fields(이름: 값), sites(위젯 id)를 더한다
async function enrichContacts(wsId: string, rows: Record<string, unknown>[]) {
  const ids = rows.map((r) => String(r.id));
  const { defs, tags, values } = await tagFieldMaps(wsId, ids);
  const sites = new Map<string, string[]>(ids.map((i) => [i, []]));
  for (let i = 0; i < ids.length; i += 200) {
    const r = must(await db().from("contact_sites").select("contact_id,widget_id").eq("workspace_id", wsId).in("contact_id", ids.slice(i, i + 200))) as { contact_id: string; widget_id: string }[];
    for (const x of r) sites.get(x.contact_id)?.push(x.widget_id);
  }
  for (const r of rows) {
    const id = String(r.id), v = values.get(id) ?? {};
    r.tags = tags.get(id) ?? [];
    r.fields = Object.fromEntries(defs.filter((d) => v[d.id] !== undefined).map((d) => [d.name, v[d.id]]));
    r.sites = (sites.get(id) ?? []).sort();
  }
}

// ---- 조각 내보내기(콘솔) ----
// 시작 시각(cutoff)까지의 행만 표 순서 + keyset(created_at, id) 로 자른다. 조각의 끝 커서는 조각 완료 이벤트에 남겨
// 다음 조각이 그 커서에서 시작한다(서버가 커서를 정하므로 여러 요청에 걸쳐도 빠지거나 겹치지 않는다).
// 상태는 events(aggregate_type "export", aggregate_id = 내보내기 id)에만 둔다. 새 테이블이 없다.
export const EXPORT_TABLES = [["contacts", "contacts"], ["contact_identities", "identities"], ["conversations", "conversations"], ["messages", "messages"], ["contact_tags", "tags"], ["contact_field_defs", "field_defs"], ["consent_items", "consent_items"], ["consent_texts", "consent_texts"], ["consent_events", "consent_events"], ["consents", "consents"]] as const;
export type ExportKey = (typeof EXPORT_TABLES)[number][1];
// 조각 하나의 행 수 상한. 운영 행의 JSON 평균 크기(474, 278, 2080, 744B, 2026-12-01 측정)로 조각 하나가 약 3MB 가 되게 잡았다.
// 긴 행이 몰려도 Vercel 응답 4.5MB 를 넘지 않게 EXPORT_CHUNK_BYTES 에서 한 번 더 자른다(그때는 조각 수가 시작 때 센 것보다 늘 수 있다).
export const EXPORT_CHUNK_ROWS: Record<ExportKey, number> = { contacts: 6000, identities: 10000, conversations: 1400, messages: 4000, tags: 5000, field_defs: 1000, consent_items: 1000, consent_texts: 500, consent_events: 5000, consents: 5000 };
export const EXPORT_CHUNK_BYTES = 4_000_000;
export const EXPORT_TTL_MS = DAY;
const PAGE = 1000;
export type ExportCursor = { t: number; after: [string, string] | null };
export type ExportChunk = { key: ExportKey; rows: Record<string, unknown>[]; next: ExportCursor | null };

// 표마다 정렬 키(시각 열, 유일 열). 동의 이력은 created_at 이 없어 occurred_at, 지금 상태(consents)는 행 id 가 없어 updated_at 과 event_id 를 쓴다.
// ponytail: consent_events 는 occurred_at 으로 cutoff 를 자른다. 이관으로 과거 시각을 넣은 행이 내보내는 도중 끼어들면 그 내보내기에 들어갈 수 있다
const KEYCOLS: Record<string, [string, string]> = { consent_events: ["occurred_at", "id"], consents: ["updated_at", "event_id"] };
const keycols = (table: string): [string, string] => KEYCOLS[table] ?? ["created_at", "id"];
const cursorOf = (table: string, r: Record<string, unknown>): [string, string] => { const [t, i] = keycols(table); return [String(r[t]), String(r[i])]; };

function keyset(table: string, wsId: string, cutoff: string, after: [string, string] | null, limit: number) {
  const [tc, ic] = keycols(table);
  let q = db().from(table).select("*").eq("workspace_id", wsId).lte(tc, cutoff);
  if (table === "contact_field_defs") q = q.is("deleted_at", null); // 지운 필드는 내보내지 않는다
  if (after) q = q.or(`${tc}.gt."${after[0]}",and(${tc}.eq."${after[0]}",${ic}.gt.${after[1]})`);
  return q.order(tc).order(ic).limit(limit);
}

// 메시지 첨부(이미지, 파일)에 zip 안 경로를 적는다. 이름, 크기, 대화 id(행의 conversation_id)는 원래 행에 있다
function withZipPaths(rows: Record<string, unknown>[]) {
  for (const r of rows) {
    if (!Array.isArray(r.attachments)) continue;
    r.attachments = (r.attachments as Record<string, unknown>[]).map((a) => (typeof a?.path === "string" ? { ...a, zip_path: zipPathOf(a.path) } : a));
  }
}

// 커서에서 조각 하나를 읽는다. 빈 표는 건너뛰고, 표 끝이면 다음 커서는 다음 표의 처음이다.
export async function readExportChunk(wsId: string, cutoff: string, cur: ExportCursor): Promise<ExportChunk> {
  let { t, after } = cur;
  for (;;) {
    const [table, key] = EXPORT_TABLES[t];
    const cap = EXPORT_CHUNK_ROWS[key];
    const rows: Record<string, unknown>[] = [];
    let a = after, bytes = 0, full = false;
    while (rows.length < cap && !full) {
      const want = Math.min(PAGE, cap - rows.length);
      const page = must(await keyset(table, wsId, cutoff, a, want)) as Record<string, unknown>[];
      for (const r of page) {
        bytes += Buffer.byteLength(JSON.stringify(r)) + 1;
        if (bytes > EXPORT_CHUNK_BYTES && rows.length) { full = true; break; }
        rows.push(r);
      }
      if (page.length < want) break;
      const last = rows[rows.length - 1];
      a = cursorOf(table, last);
    }
    if (full) {
      // 크기로 잘랐으면 남은 행이 있다. 다음 조각은 마지막으로 담은 행 뒤에서 시작한다
      const last = rows[rows.length - 1];
      if (key === "messages") withZipPaths(rows);
      if (key === "contacts") await enrichContacts(wsId, rows);
      return { key, rows, next: { t, after: cursorOf(table, last) } };
    }
    if (key === "messages") withZipPaths(rows);
    if (key === "contacts") await enrichContacts(wsId, rows);
    const nextTable: ExportCursor | null = t + 1 < EXPORT_TABLES.length ? { t: t + 1, after: null } : null;
    if (!rows.length && nextTable) { t = nextTable.t; after = null; continue; }
    if (rows.length < cap) return { key, rows, next: nextTable };
    // 상한만큼 찼으면 남은 행이 있는지 한 줄만 본다(정확히 상한 배수일 때 빈 조각을 만들지 않게)
    const last = rows[rows.length - 1];
    const end = cursorOf(table, last);
    const more = (must(await keyset(table, wsId, cutoff, end, 1)) as unknown[]).length > 0;
    return { key, rows, next: more ? { t, after: end } : nextTable };
  }
}

// 표마다 cutoff 까지의 행 수를 세서 전체 조각 수를 낸다(진행 표시용, 최소 1)
export async function countExportChunks(wsId: string, cutoff: string): Promise<{ chunks: number; rows: Record<ExportKey, number> }> {
  const rows = {} as Record<ExportKey, number>;
  let chunks = 0;
  for (const [table, key] of EXPORT_TABLES) {
    let cq = db().from(table).select("*", { count: "exact", head: true }).eq("workspace_id", wsId).lte(keycols(table)[0], cutoff);
    if (table === "contact_field_defs") cq = cq.is("deleted_at", null);
    const r = await cq;
    if (r.error) throw new Error(`${table}: ${r.error.message}`);
    rows[key] = r.count ?? 0;
    chunks += Math.ceil(rows[key] / EXPORT_CHUNK_ROWS[key]);
  }
  return { chunks: Math.max(1, chunks), rows };
}

export type ExportActor = { type: string; id: string | null };
type ExportEvent = { id: number; type: string; payload: Record<string, unknown>; created_at: string };
const emit = (wsId: string, exportId: string, actor: ExportActor, type: string, payload: Record<string, unknown>) =>
  rpc("emit_event", { p_ws: wsId, p_type: type, p_agg_type: "export", p_agg_id: exportId, p_actor: actor, p_payload: { ...payload, visibility: "internal" } });

export type ExportInfo = { id: string; cutoff: string; chunks: number; startedAt: string };
const infoOf = (e: ExportEvent & { aggregate_id: string }): ExportInfo =>
  ({ id: e.aggregate_id, cutoff: String(e.payload.cutoff), chunks: Number(e.payload.chunks), startedAt: e.created_at });

// 하루 1회 판단: 24시간 안에 시작한 내보내기(있으면 그것을 이어 받게 돌려준다)
export async function recentExport(wsId: string): Promise<ExportInfo | null> {
  const r = must(await db().from("events").select("id,type,payload,created_at,aggregate_id").eq("workspace_id", wsId)
    .eq("type", "workspace.export_started").gt("created_at", new Date(Date.now() - EXPORT_TTL_MS).toISOString())
    .order("id", { ascending: false }).limit(1)) as (ExportEvent & { aggregate_id: string })[];
  return r[0] ? infoOf(r[0]) : null;
}

export async function startExport(wsId: string, actor: ExportActor, mode: "chunks" | "stream"): Promise<ExportInfo> {
  const id = crypto.randomUUID();
  const cutoff = new Date().toISOString();
  const { chunks, rows } = await countExportChunks(wsId, cutoff);
  await emit(wsId, id, actor, "workspace.export_started", { cutoff, chunks, rows, mode });
  return { id, cutoff, chunks, startedAt: cutoff };
}

export async function getExport(wsId: string, id: string): Promise<ExportInfo | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const r = must(await db().from("events").select("id,type,payload,created_at,aggregate_id").eq("workspace_id", wsId)
    .eq("aggregate_type", "export").eq("aggregate_id", id).eq("type", "workspace.export_started").limit(1)) as (ExportEvent & { aggregate_id: string })[];
  return r[0] ? infoOf(r[0]) : null;
}

const exportEvents = (wsId: string, id: string) => db().from("events").select("id,type,payload,created_at").eq("workspace_id", wsId).eq("aggregate_type", "export").eq("aggregate_id", id);

export const EXPORT_INFLIGHT_MS = 70_000; // maxDuration(60s 조각) + 여유. 그 안에 끝나지 않은 조각은 죽은 것으로 본다

// 조각 n 의 시작 커서. n=1 이면 처음, 아니면 조각 n-1 의 완료 이벤트가 있어야 한다(없으면 순서 위반)
async function cursorFor(wsId: string, id: string, n: number): Promise<ExportCursor | null | "order"> {
  if (n === 1) return { t: 0, after: null };
  const r = must(await exportEvents(wsId, id).eq("type", "workspace.export_chunk").eq("payload->>n", String(n - 1)).order("id", { ascending: false }).limit(1)) as ExportEvent[];
  if (!r[0]) return "order";
  return (r[0].payload.next as ExportCursor | null) ?? null;
}

// 이어 받을 조각 번호: 완료한 마지막 조각 + 1(없으면 1). 다 받았으면 null
export async function nextChunkOf(wsId: string, id: string): Promise<number | null> {
  const r = must(await exportEvents(wsId, id).eq("type", "workspace.export_chunk").order("id", { ascending: false }).limit(1)) as ExportEvent[];
  if (!r[0]) return 1;
  return r[0].payload.next ? Number(r[0].payload.n) + 1 : null;
}

export type ChunkResult ={ ok: true; n: number; total: number; exported_at: string; key: ExportKey; rows: Record<string, unknown>[]; done: boolean } | { ok: false; error: "expired" | "order" | "busy" | "past_end" };

// 조각 하나를 받는다. sequential 이면 같은 내보내기의 조각이 진행 중일 때 거절한다(Free 의 한 번에 한 조각).
export async function exportChunk(wsId: string, exp: ExportInfo, n: number, actor: ExportActor, opts: { sequential: boolean }): Promise<ChunkResult> {
  if (Date.now() - Date.parse(exp.startedAt) > EXPORT_TTL_MS) return { ok: false, error: "expired" };
  const cur = await cursorFor(wsId, exp.id, n);
  if (cur === "order") return { ok: false, error: "order" };
  if (cur === null) return { ok: false, error: "past_end" };
  if (opts.sequential) {
    // ponytail: 확인과 표시 사이가 원자적이지 않다. 같은 순간 두 요청은 둘 다 통과할 수 있다(조각을 다시 받는 것과 같은 결과라 데이터는 안 깨진다).
    const last = must(await exportEvents(wsId, exp.id).order("id", { ascending: false }).limit(1)) as ExportEvent[];
    if (last[0]?.type === "workspace.export_chunk_started" && Date.now() - Date.parse(last[0].created_at) < EXPORT_INFLIGHT_MS) return { ok: false, error: "busy" };
    await emit(wsId, exp.id, actor, "workspace.export_chunk_started", { n });
  }
  const c = await readExportChunk(wsId, exp.cutoff, cur);
  await emit(wsId, exp.id, actor, "workspace.export_chunk", { n, rows: c.rows.length, next: c.next });
  if (!c.next) await emit(wsId, exp.id, actor, "workspace.export_completed", { chunks: n });
  return { ok: true, n, total: exp.chunks, exported_at: exp.cutoff, key: c.key, rows: c.rows, done: !c.next };
}

// Partner: export.json 과 첨부파일 원본을 zip 하나로 흘려보낸다(조각 하나와 파일 하나만 메모리에 둔다).
// export.json 은 지금과 같은 JSON 구조이고 행 하나가 한 줄이다. 끊기면 클라이언트가 같은 내보내기로 조각과 파일을 하나씩 다시 받는다.
// ponytail: 이어 받기는 같은 기준 시점으로 처음부터 다시 받는다. 받은 파일을 건너뛰려면 클라이언트가 zip 을 읽어야 한다.
type FileRef = { path: string; zip: string };
async function* exportJsonLines(wsId: string, exp: ExportInfo, head: Record<string, unknown>, actor: ExportActor, files: FileRef[]) {
  yield JSON.stringify(head).slice(0, -1) + "\n";
  let cur: ExportCursor | null = { t: 0, after: null }, n = 0, opened = -1, first = true;
  const open = (t: number) => { let s = ""; while (opened < t) { if (opened >= 0) s += "]\n"; opened++; s += `,"${EXPORT_TABLES[opened][1]}":[\n`; first = true; } return s; };
  while (cur) {
    const c: ExportChunk = await readExportChunk(wsId, exp.cutoff, cur);
    n++;
    await emit(wsId, exp.id, actor, "workspace.export_chunk", { n, rows: c.rows.length, next: c.next });
    if (c.key === "messages") files.push(...attachmentFiles(c.rows));
    let s = open(EXPORT_TABLES.findIndex((x) => x[1] === c.key));
    for (const r of c.rows) { s += (first ? "" : ",") + JSON.stringify(r) + "\n"; first = false; }
    yield s;
    cur = c.next;
  }
  yield open(EXPORT_TABLES.length - 1) + "]\n}\n";
}

export function exportZipStream(wsId: string, exp: ExportInfo, head: Record<string, unknown>, actor: ExportActor): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  async function* parts() {
    const z = zipWriter(), files: FileRef[] = [];
    yield z.begin("export.json");
    for await (const s of exportJsonLines(wsId, exp, head, actor, files)) yield z.data(enc.encode(s));
    yield z.end();
    let missing = 0;
    for (const f of files) {
      const r = await db().storage.from("attachments").download(f.path);
      if (r.error || !r.data) { missing++; continue; } // 저장소에서 지워진 파일은 건너뛰고 완료 기록에 수만 남긴다
      yield z.begin(f.zip);
      yield z.data(new Uint8Array(await r.data.arrayBuffer()));
      yield z.end();
    }
    yield z.finish();
    await emit(wsId, exp.id, actor, "workspace.export_completed", { files: files.length - missing, missing });
  }
  const it = parts();
  return new ReadableStream({
    async pull(ctl) { const r = await it.next(); if (r.done) ctl.close(); else ctl.enqueue(r.value); },
    async cancel() { await it.return(undefined); },
  });
}

// 메시지 행의 이미지, 파일 첨부(저장소 경로가 있는 것)
function attachmentFiles(rows: Record<string, unknown>[]): FileRef[] {
  const out: FileRef[] = [];
  for (const r of rows) for (const a of (Array.isArray(r.attachments) ? r.attachments : []) as { path?: unknown; zip_path?: unknown }[]) {
    if (typeof a?.path === "string" && typeof a.zip_path === "string") out.push({ path: a.path, zip: a.zip_path });
  }
  return out;
}

// 고객 CSV: 머리글을 가져오기 템플릿과 같게(워크스페이스 언어) 맞춘다. 내보낸 파일을 고쳐 그대로 다시 가져올 수 있다(뒤의 두 열은 가져올 때 무시한다). 사이트 열은 사이트 이름을 쉼표로 잇는다.
// 태그 열은 쉼표로 잇고, 추가 필드 열은 순서대로 필드 이름을 머리글로 쓴다(가져오기의 '그 밖의 열'이 같은 이름으로 맞춘다).
export function contactsCsv(x: { contacts: Record<string, unknown>[]; identities: Record<string, unknown>[]; defs?: FieldDef[]; tags?: Map<string, string[]>; values?: Map<string, Record<string, string>>; sites?: Map<string, string[]> }, locale: Locale = "ko"): string {
  const defs = x.defs ?? [];
  const by = new Map<string, { email: string[]; phone: string[] }>();
  for (const i of x.identities) {
    const e = by.get(String(i.contact_id)) ?? { email: [], phone: [] };
    (i.kind === "email" ? e.email : e.phone).push(i.kind === "email" || !String(i.value).startsWith("+82") ? String(i.value) : fmtPhone(String(i.value)));
    by.set(String(i.contact_id), e);
  }
  const head = [...IMPORT_COLS.contacts.map((c) => colLabel("contacts", c, locale)), t(locale, "import.col.contacts.site"), t(locale, "import.col.contacts.tags"), ...defs.map((d) => d.name), t(locale, "import.col.contacts.createdAt"), t(locale, "import.col.contacts.lastSeenAt")];
  const rows = x.contacts.map((c) => {
    const e = by.get(String(c.id));
    const v = x.values?.get(String(c.id)) ?? {};
    return [c.name, e?.email.join(" "), e?.phone.join(" "), c.external_id, c.memo, (x.sites?.get(String(c.id)) ?? []).join(","), (x.tags?.get(String(c.id)) ?? []).join(","), ...defs.map((d) => v[d.id] ?? ""), c.created_at, c.last_seen_at];
  });
  return toCsv([head, ...rows]);
}

// ---- 자동 파기(하루 한 번) ----
const chatCut = () => { const d = new Date(); d.setFullYear(d.getFullYear() - RETENTION.chatYears); return d.toISOString(); };

// ---- 문의 고객 연락처 파기 ----
// 지워지는 대화의 고객을 대화를 지우기 전에 events 에 "파기 예정"으로 남기고(고객 id 만), 판정과 삭제는 purgeStaleContacts 가 한다.
// 대화나 연락처 파기가 중간에 실패해도 표시가 남아 다음 실행이 이어 받는다. 표시의 aggregate_id 는 워크스페이스라 고객, 대화 삭제에 휩쓸리지 않는다.
const CONTACT_PURGE_SLUG = "proofer"; // 전체 고객사 적용은 따로 정한다
const PENDING = "contact.purge_pending";
type StaleConv = { id: string; workspace_id: string; contact_id: string | null; source?: string | null; import_id?: string | null };
type ContactRow = { id: string; workspace_id: string; merged_into: string | null; source: string | null; import_id: string | null; send_mail_off_at: string | null; send_sms_off_at: string | null; deleted_at: string | null };
const CONTACT_COLS = "id,workspace_id,merged_into,source,import_id,send_mail_off_at,send_sms_off_at,deleted_at";

// 병합 묶음: merged_into 를 끝까지 따라간 고객과 그 고객에 합쳐진 모든 고객(여러 번 병합한 것 포함). members[0] 이 대표
async function bundleOf(wsId: string, id: string): Promise<ContactRow[]> {
  const one = async (cid: string) => (must(await db().from("contacts").select(CONTACT_COLS).eq("workspace_id", wsId).eq("id", cid)) as ContactRow[])[0];
  let root = await one(id);
  for (const seen = new Set<string>(); root?.merged_into && !seen.has(root.id); ) { seen.add(root.id); root = await one(root.merged_into); }
  if (!root) return [];
  const members = [root];
  for (let i = 0; i < members.length; i++) {
    const kids = must(await db().from("contacts").select(CONTACT_COLS).eq("workspace_id", wsId).eq("merged_into", members[i].id)) as ContactRow[];
    members.push(...kids.filter((k) => !members.some((m) => m.id === k.id)));
  }
  return members;
}

const someRow = async (q: PromiseLike<{ data: unknown; error: { message: string } | null }>) => (must(await q) as unknown[]).length > 0;
// 3년 안의 폼 응답(제출 시각, 없으면 만든 시각)
const recentResponse = (col: "contact_id" | "conversation_id", ids: string[], cut: string) =>
  someRow(db().from("form_responses").select("id").in(col, ids).or(`submitted_at.gte.${cut},and(submitted_at.is.null,created_at.gte.${cut})`).limit(1));

async function markStaleContacts(wsId: string, rows: StaleConv[], cut: string) {
  const mine = rows.filter((r) => r.workspace_id === wsId && r.contact_id);
  for (const cid of new Set(mine.map((r) => r.contact_id!))) {
    const cids = (await bundleOf(wsId, cid)).map((m) => m.id);
    if (!cids.length) continue;
    const convs = mine.filter((r) => r.contact_id === cid);
    // 지우고 나면 알 수 없는 것을 여기서 남긴다: 위젯이 만든 고객인지(기기), 대화와 함께 지워지는 남길 근거
    const device = await someRow(db().from("devices").select("id").in("contact_id", cids).limit(1));
    const keep = convs.some((r) => r.import_id || (r.source && r.source !== "quiry")) || await recentResponse("conversation_id", convs.map((r) => r.id), cut);
    await rpc("emit_event", { p_ws: wsId, p_type: PENDING, p_agg_type: "purge", p_agg_id: wsId, p_actor: { type: "system" }, p_payload: { contact_id: cids[0], device, keep, visibility: "internal" } });
  }
}

// 남길 이유가 있으면 true
async function keepContact(members: ContactRow[], cut: string): Promise<boolean> {
  if (members.some((m) => m.source !== "quiry" || m.import_id || m.send_mail_off_at || m.send_sms_off_at)) return true;
  const cids = members.map((m) => m.id);
  for (const t of ["consents", "consent_events", "send_recipients", "import_changes", "import_contacts", "customer_contacts"]) {
    if (await someRow(db().from(t).select("contact_id").in("contact_id", cids).limit(1))) return true;
  }
  // 운영자가 발송하려고 직접 추가한 고객(cmd_send_contacts_ensure 가 남긴 이벤트)
  if (await someRow(db().from("events").select("id").in("aggregate_id", cids).eq("type", "contact.created").eq("payload->>via", "send").limit(1))) return true;
  if (await someRow(db().from("conversations").select("id").in("contact_id", cids).or(`last_message_at.gte.${cut},and(last_message_at.is.null,created_at.gte.${cut})`).limit(1))) return true;
  return recentResponse("contact_id", cids, cut);
}

// 파기 예정 표시를 판정해 처리한다. 지우거나 남기기로 정한 고객의 표시는 없애고, 실패한 고객의 표시는 남겨 다음에 다시 한다.
// contacts_purged 는 지운 묶음 수(사람 수), contacts_unjudged 는 문의로 생겼는지 알 수 없어 남긴 수.
// ponytail: 고객마다 조회한다. 하루 대상이 수백 명이 되면 .in() 으로 묶는다(시간이 끊겨도 남은 표시는 다음 날 처리한다)
export async function purgeStaleContacts(): Promise<{ counts: Counts; errors: string[] }> {
  const counts: Counts = {}, errors: string[] = [];
  const cut = chatCut();
  const ws = (must(await db().from("workspaces").select("id").eq("slug", CONTACT_PURGE_SLUG)) as { id: string }[])[0];
  if (!ws) return { counts, errors };
  const marks = await readAll<{ id: number; payload: { contact_id: string; device: boolean; keep: boolean } }>(() => db().from("events").select("id,payload").eq("workspace_id", ws.id).eq("type", PENDING), ["id"]);
  const byContact = new Map<string, typeof marks>();
  for (const m of marks) byContact.set(m.payload.contact_id, [...(byContact.get(m.payload.contact_id) ?? []), m]);
  for (const [cid, list] of byContact) {
    try {
      const members = await bundleOf(ws.id, cid);
      if (members.length && !members[0].deleted_at && !list.some((m) => m.payload.keep) && !(await keepContact(members, cut))) {
        if (!list.some((m) => m.payload.device)) add(counts, "contacts_unjudged", 1);
        else {
          // deleteContact 는 바로 아래 병합 고객까지만 지운다. 더 깊은 것부터 지우고 대표를 마지막에 지운다
          for (const m of [...members].reverse()) if (m === members[0] || members.some((k) => k.merged_into === m.id)) await deleteContactData(ws.id, m.id);
          add(counts, "contacts_purged", 1);
        }
      }
      await delIn("events", "id", list.map((m) => String(m.id)));
    } catch (e) {
      // DB 오류 문구에는 값이 섞일 수 있어 어느 단계인지만 남긴다
      errors.push(`contact ${cid}: ${/^[a-z_ ]+(?=:)/.exec((e as Error).message)?.[0] ?? "error"}`);
    }
  }
  return { counts, errors };
}

// 마지막 연락(대화는 last_message_at, 대화 없는 폼 응답은 submitted_at)이 RETENTION.chatYears 년 지난 문의를 지운다(처리방침 chatRetention).
// 대화를 지울 때 첨부 파일, 메시지, 알림, 이벤트, 그 대화에 붙은 form_responses 도 함께 지운다.
export async function purgeStaleChats(): Promise<Counts> {
  const c: Counts = {};
  const cut = chatCut();
  const marked = (must(await db().from("workspaces").select("id").eq("slug", CONTACT_PURGE_SLUG)) as { id: string }[])[0];
  for (;;) {
    const rows = must(await db().from("conversations").select("id,workspace_id,contact_id,source,import_id")
      .or(`last_message_at.lt.${cut},and(last_message_at.is.null,created_at.lt.${cut})`).limit(200)) as StaleConv[];
    if (!rows.length) break;
    if (marked) await markStaleContacts(marked.id, rows, cut); // 지우기 전에. 실패하면 이 대화는 지우지 않고 다음에 다시 한다
    const convs = rows.map((r) => r.id);
    const notifs = (await idsIn("notifications", "conversation_id", convs)).map((r) => r.id);
    const msgs = await idsIn("messages", "conversation_id", convs, "id,event_id");
    const events = [...new Set(msgs.map((m) => m.event_id).filter(Boolean))];
    for (const r of rows) add(c, "attachment_files", await removeAttachmentFolder(`${r.workspace_id}/${r.id}`));
    add(c, "deliveries", await delIn("deliveries", "notification_id", notifs));
    add(c, "notifications", await delIn("notifications", "id", notifs));
    add(c, "messages", await delIn("messages", "conversation_id", convs));
    add(c, "events", await delIn("events", "id", events) + await delIn("events", "aggregate_id", convs));
    add(c, "form_responses", await delIn("form_responses", "conversation_id", convs));
    add(c, "conversations", await delIn("conversations", "id", convs));
  }
  const o = await db().from("form_responses").delete({ count: "exact" }).is("conversation_id", null)
    .or(`submitted_at.lt.${cut},and(submitted_at.is.null,created_at.lt.${cut})`);
  if (o.error) throw new Error(`form_responses: ${o.error.message}`);
  add(c, "form_responses", o.count ?? 0);
  return c;
}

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
  await step("claimables", purgeExpiredClaimables); // 기한 지난 연결 전 임시 워크스페이스
  const dueAcc = must(await db().from("accounts").select("id").lt("deleted_at", ago(RETENTION.accountGraceDays))) as { id: string }[];
  for (const a of dueAcc) {
    try { await purgeAccount(a.id); add(counts, "accounts", 1); } catch (e) { errors.push(`account ${a.id}: ${(e as Error).message}`); }
  }
  // 연락처 판정은 대화 파기가 끝까지 된 실행에서만 한다. 중간에 실패하면 함께 지워진 근거(최근 폼 응답 등)를 예정 표시만 갖고 있어, 표시를 모아 둔 채 다음으로 미룬다
  try {
    for (const [k, n] of Object.entries(await purgeStaleChats())) add(counts, `chat_${k}`, n);
    try { const r = await purgeStaleContacts(); for (const [k, n] of Object.entries(r.counts)) add(counts, k, n); errors.push(...r.errors); } catch (e) { errors.push(`stale_contacts: ${(e as Error).message}`); }
  } catch (e) { errors.push(`stale_chats: ${(e as Error).message}`); }
  await step("contact_fields", async () => { const r = await db().rpc("purge_contact_fields"); if (r.error) throw new Error(r.error.message); return (r.data as number) ?? 0; }); // 지운 지 24시간 지난 추가 필드와 값
  await step("processing_log", purgeProcessingLog);
  await step("access_logs", () => { const d = new Date(); d.setMonth(d.getMonth() - RETENTION.accessLogMonths); return del(db().from("access_logs").delete({ count: "exact" }).lt("at", d.toISOString())); });
  await step("payment_retention", async () => { const r = await db().rpc("payment_retention_purge"); if (r.error) throw new Error(r.error.message); return (r.data as number) ?? 0; }); // 5년 지난 결제 보관 행
  await step("import_plans", purgeStalePlans); // 끝내지 않은 가져오기 계획 파일(개인정보가 든 CSV 내용)
  await logDeletion("purge", null, null, counts);
  return { counts, errors };
}
