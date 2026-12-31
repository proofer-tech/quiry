import "server-only";
import { db, must, readIn, rpc } from "@/lib/db";
import { normEmail, normPhone } from "@/lib/identity";
import { t as tr, type Locale } from "@/lib/i18n";
import type { Activity, ActSvc } from "@/lib/crm-data";

// 고객(lead) 데이터의 주인. 고객 만들기-수정-합치기-태그-추가 필드의 읽기와 쓰기는 이 모듈 함수만 거친다(docs/contact-tags.md).
// 이 줄 아래: 태그와 추가 필드. 읽기는 서버 키로 직접, 쓰기는 모두 cmd_* RPC 로 한다.
// 권한과 사이트 범위 판정은 RPC 가 p_account 로 한다(forbidden:<키>, out_of_scope, locked, not_found, name_taken, invalid_value:<이름>, kind_in_use 로 던진다).
// 범위 밖 고객의 값을 읽는 경로는 호출자가 contactScope 로 먼저 거른다(여기는 워크스페이스만 본다).

export type Tag = { id: string; name: string; color: string; created_at: string };
export type FieldKind = "text" | "number" | "date" | "select" | "link";
export type FieldDef = { id: string; name: string; kind: FieldKind; options: string[] | null; position: number; created_at: string; deleted_at: string | null };

// 워크스페이스의 태그(이름순)
export async function listTags(ws: string): Promise<Tag[]> {
  const rows = must(await db().from("contact_tags").select("id,name,color,created_at").eq("workspace_id", ws)) as Tag[];
  return rows.sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

// 워크스페이스의 필드 정의(순서대로). 지운 것은 withDeleted 일 때만 담는다(설정의 되돌리기 목록).
export async function listFieldDefs(ws: string, withDeleted = false): Promise<FieldDef[]> {
  let q = db().from("contact_field_defs").select("id,name,kind,options,position,created_at,deleted_at").eq("workspace_id", ws);
  if (!withDeleted) q = q.is("deleted_at", null);
  return (must(await q.order("position").order("created_at")) as FieldDef[]);
}

// 고객 여러 명의 태그. 키는 고객 id, 없으면 빈 배열
export async function tagsOf(ws: string, contactIds: string[]): Promise<Map<string, Tag[]>> {
  const out = new Map<string, Tag[]>(contactIds.map((id) => [id, []]));
  if (!contactIds.length) return out;
  const tags = new Map((await listTags(ws)).map((t) => [t.id, t]));
  for (let i = 0; i < contactIds.length; i += 200) {
    const rows = must(await db().from("contact_tag_links").select("contact_id,tag_id").eq("workspace_id", ws).in("contact_id", contactIds.slice(i, i + 200))) as { contact_id: string; tag_id: string }[];
    for (const r of rows) { const t = tags.get(r.tag_id); if (t) out.get(r.contact_id)!.push(t); }
  }
  for (const l of out.values()) l.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return out;
}

// 고객 여러 명의 필드 값(지운 필드는 뺀다). 키는 고객 id, 값은 { 필드 id: 값 }
export async function fieldValuesOf(ws: string, contactIds: string[]): Promise<Map<string, Record<string, string>>> {
  const out = new Map<string, Record<string, string>>(contactIds.map((id) => [id, {}]));
  if (!contactIds.length) return out;
  const live = new Set((await listFieldDefs(ws)).map((d) => d.id));
  for (let i = 0; i < contactIds.length; i += 200) {
    const rows = must(await db().from("contact_field_values").select("contact_id,field_id,value").eq("workspace_id", ws).in("contact_id", contactIds.slice(i, i + 200))) as { contact_id: string; field_id: string; value: string }[];
    for (const r of rows) if (live.has(r.field_id)) out.get(r.contact_id)![r.field_id] = r.value;
  }
  return out;
}

// 고객 하나: 태그와 값
export async function contactTagFields(ws: string, id: string): Promise<{ tags: Tag[]; values: Record<string, string> }> {
  const [t, v] = await Promise.all([tagsOf(ws, [id]), fieldValuesOf(ws, [id])]);
  return { tags: t.get(id) ?? [], values: v.get(id) ?? {} };
}

// ---- 태그 쓰기 ----
export const createTag = (account: string, ws: string, name: string) =>
  rpc<Tag & { created: boolean }>("cmd_contact_tag_create", { p_account: account, p_ws: ws, p_name: name });
export const updateTag = (account: string, ws: string, id: string, a: { name?: string; color?: string }) =>
  rpc<Tag>("cmd_contact_tag_update", { p_account: account, p_ws: ws, p_id: id, p_name: a.name ?? null, p_color: a.color ?? null });
export const mergeTags = (account: string, ws: string, from: string, into: string) =>
  rpc<number>("cmd_contact_tag_merge", { p_account: account, p_ws: ws, p_from: from, p_into: into });
export const deleteTag = (account: string, ws: string, id: string) =>
  rpc<null>("cmd_contact_tag_delete", { p_account: account, p_ws: ws, p_id: id });
// 고객 여러 명에 달고 뺀다. add 는 이름(없으면 만든다), remove 는 태그 id. 바뀐 고객 수를 돌려준다.
export const applyTags = (account: string, ws: string, contacts: string[], a: { add?: string[]; remove?: string[] }) =>
  rpc<{ changed: number; tags: (Tag & { created: boolean })[] }>("cmd_contact_tags_apply", { p_account: account, p_ws: ws, p_contacts: contacts, p_add: a.add ?? [], p_remove: a.remove ?? [] });

// ---- 필드 쓰기 ----
export const createField = (account: string, ws: string, a: { name: string; kind: FieldKind; options?: string[] }) =>
  rpc<FieldDef>("cmd_contact_field_create", { p_account: account, p_ws: ws, p_name: a.name, p_kind: a.kind, p_options: a.options ?? null });
export const updateField = (account: string, ws: string, id: string, a: { name?: string; kind?: FieldKind; options?: string[] }) =>
  rpc<FieldDef>("cmd_contact_field_update", { p_account: account, p_ws: ws, p_id: id, p_name: a.name ?? null, p_kind: a.kind ?? null, p_options: a.options ?? null });
export const reorderFields = (account: string, ws: string, ids: string[]) =>
  rpc<null>("cmd_contact_field_reorder", { p_account: account, p_ws: ws, p_ids: ids });
export const deleteField = (account: string, ws: string, id: string) =>
  rpc<null>("cmd_contact_field_delete", { p_account: account, p_ws: ws, p_id: id });
export const restoreField = (account: string, ws: string, id: string) =>
  rpc<FieldDef>("cmd_contact_field_restore", { p_account: account, p_ws: ws, p_id: id });
// 고객 필드 값 쓰기. values 는 { 필드 id: 값 }, null 이나 빈 문자열은 값을 지운다. 종류별 검증은 RPC 가 한다.
export const setFieldValues = (account: string, ws: string, contact: string, values: Record<string, string | null>) =>
  rpc<{ changed: number }>("cmd_contact_fields_set", { p_account: account, p_ws: ws, p_contact: contact, p_values: values });

// contact.updated payload 에 더하는 태그 이름과 필드 값(이름 키). SQL 의 contact_tag_field_snapshot 과 같은 모양이다.
export async function tagFieldSnapshot(ws: string, id: string): Promise<{ tags: string[]; fields: Record<string, string> }> {
  const [defs, { tags, values }] = await Promise.all([listFieldDefs(ws), contactTagFields(ws, id)]);
  return { tags: tags.map((x) => x.name), fields: Object.fromEntries(defs.filter((d) => values[d.id] !== undefined).map((d) => [d.name, values[d.id]])) };
}

// ---- 고객 수정 ----
export type ContactEditIn = { name?: string | null; memo?: string | null; email?: string | null; phone?: string | null; external_id?: string | null };

// 고객 이름, 메모, 대표 이메일, 대표 휴대폰을 고친다. 바뀐 칸 이름을 돌려주고 검증 실패는 error 코드로 돌려준다.
// 연락처가 여러 개면 가장 먼저 등록한 값(대표)만 바꾸고, 바뀐 값은 확인 안 됨으로 둔다. 빈 값은 대표 값을 지운다.
// ponytail: 대표 값만 다룬다. 여러 연락처 관리는 별도 화면이 필요하다
export async function editContact(ws: string, id: string, a: ContactEditIn): Promise<{ fields: string[] } | { error: "invalid_email" | "invalid_phone" | "invalid_external_id" | "duplicate" | "not_found" }> {
  const patch: Record<string, string | null> = {};
  if (a.name !== undefined) patch.name = a.name?.trim().slice(0, 100) || null;
  if (a.memo !== undefined) patch.memo = a.memo?.slice(0, 4000) || null;
  if (a.external_id !== undefined) patch.external_id = a.external_id?.trim() || null;
  const idents: [("email" | "phone"), string | null][] = [];
  for (const k of ["email", "phone"] as const) {
    const raw = a[k];
    if (raw === undefined) continue;
    const v = raw?.trim() ? (k === "email" ? normEmail(raw) : normPhone(raw)) : null;
    if (raw?.trim() && !v) return { error: k === "email" ? "invalid_email" : "invalid_phone" };
    idents.push([k, v]);
  }
  if (Object.keys(patch).length) {
    if (patch.external_id && patch.external_id.length > 200) return { error: "invalid_external_id" };
    // 회원 ID 는 워크스페이스 안에서 고유하다(contacts_external_idx). 다른 고객이 쓰는 값이면 duplicate
    const u = await db().from("contacts").update(patch).eq("id", id).eq("workspace_id", ws).select("id").maybeSingle();
    if (u.error) return u.error.code === "23505" ? { error: "duplicate" } : (() => { throw new Error(u.error.message); })();
    if (!u.data) return { error: "not_found" };
  } else if (!must(await db().from("contacts").select("id").eq("id", id).eq("workspace_id", ws).maybeSingle())) return { error: "not_found" };
  const fields = Object.keys(patch);
  for (const [kind, v] of idents) {
    const rows = must(await db().from("contact_identities").select("id,value").eq("contact_id", id).eq("kind", kind).order("created_at").order("id")) as { id: string; value: string }[];
    const cur = rows[0];
    if ((cur?.value ?? null) === v) continue;
    if (!v) { must(await db().from("contact_identities").delete().eq("id", cur.id)); }
    else if (rows.some((r) => r.value === v)) {
      // 이미 가진 다른 값이면 대표 자리의 값만 지워 그 값이 대표가 되게 한다
      must(await db().from("contact_identities").delete().eq("id", cur.id));
    } else if (cur) {
      const r = await db().from("contact_identities").update({ value: v, verified_at: null }).eq("id", cur.id);
      if (r.error) return r.error.code === "23505" ? { error: "duplicate" } : (() => { throw new Error(r.error.message); })();
    } else must(await db().from("contact_identities").insert({ workspace_id: ws, contact_id: id, kind, value: v, notify: kind === "email" }));
    fields.push(kind);
  }
  return { fields };
}

// ---- 고객 병합 ----

// 고객 병합 공용 함수(콘솔 merge 와 MCP merge_contacts 가 같이 쓴다). 범위 확인과 처리 기록은 부르는 쪽이 한다.
// 함수가 인증된 이메일을 옮길 때 상대의 미인증 같은 이메일과 부딪힌다(contact_identities_verified_uq). 그 방향이면 뒤집어 합친다.
// 같은 워크스페이스에 둘 다 없으면 null, 합쳤으면 { from, into }(뒤집힌 뒤의 방향)
export async function mergeContactsCore(wsId: string, accountId: string, from: string, into: string) {
  const both = must(await db().from("contacts").select("id").eq("workspace_id", wsId).is("locked_at", null).in("id", [from, into])) as unknown[]; // 잠긴 고객(Free 한도)은 없는 것으로 본다
  if (both.length !== 2) return null;
  const ids = must(await db().from("contact_identities").select("contact_id,kind,value,verified_at").in("contact_id", [from, into])) as { contact_id: string; kind: string; value: string; verified_at: string | null }[];
  const clash = ids.some((a) => a.contact_id === from && a.verified_at && ids.some((o) => o.contact_id === into && !o.verified_at && o.kind === a.kind && o.value === a.value));
  const [src, dst] = clash ? [into, from] : [from, into];
  await rpc("cmd_merge_contacts", { p_account: accountId, p_from: src, p_into: dst });
  return { from: src, into: dst };
}

// ---- 위젯이 고객에 남기는 값 ----
// 값이 실제로 바뀐 칸만 contact.updated(actor contact, internal)로 남긴다. 같은 값을 다시 써도 이벤트는 없다(두 번 받아도 결과가 같다).
// ponytail: 읽고 쓰는 사이 경쟁은 막지 않는다. 갱신된 행이 있을 때만 이벤트를 남기는 것까지만 한다
async function patchContact(contactId: string, patch: { name?: string; locale?: string }, onlyIfEmpty = false) {
  const cur = must(await db().from("contacts").select("workspace_id,name,locale").eq("id", contactId).maybeSingle()) as { workspace_id: string; name: string | null; locale: string | null } | null;
  if (!cur) return;
  const changed = (Object.keys(patch) as ("name" | "locale")[]).filter((k) => cur[k] !== patch[k] && !(onlyIfEmpty && k === "name" && cur.name));
  if (!changed.length) return;
  let q = db().from("contacts").update(Object.fromEntries(changed.map((k) => [k, patch[k]]))).eq("id", contactId);
  if (onlyIfEmpty && changed.includes("name")) q = q.is("name", null);
  if (!must(await q.select("id")).length) return;
  await rpc("emit_event", { p_ws: cur.workspace_id, p_type: "contact.updated", p_agg_type: "contact", p_agg_id: contactId,
    p_actor: { type: "contact", id: contactId }, p_payload: { contact_id: contactId, changed, visibility: "internal" } });
}
// 언어는 부가 값이라 실패해도 위젯 요청을 막지 않는다
export const setLocale = (contactId: string, locale: string) => patchContact(contactId, { locale }).catch(() => {});
// onlyIfEmpty 이면 이름이 비어 있을 때만 넣는다
export const setName = (contactId: string, name: string, onlyIfEmpty = false) => patchContact(contactId, { name }, onlyIfEmpty);

// ---- 고객 삭제 ----
// 이 고객에 병합된 모든 고객의 id(자신은 뺀다). 병합은 바로 위 고객만 가리키므로(a -> b -> c) 더 나오지 않을 때까지 한 단계씩 내려간다.
export async function mergedIds(wsId: string, contactId: string): Promise<string[]> {
  const seen = new Set([contactId]);
  for (let level = [contactId]; level.length;) {
    const rows = await readIn<{ id: string }>(level, (part) => db().from("contacts").select("id").eq("workspace_id", wsId).in("merged_into", part), ["id"]);
    level = rows.map((r) => r.id).filter((id) => !seen.has(id));
    level.forEach((id) => seen.add(id));
  }
  seen.delete(contactId);
  return [...seen];
}
// 합쳐진 옛 고객까지 지운 것으로 처리한다(soft delete). 먼저 contact.deleted 이벤트를 발행하고 소비자(문의 쪽 정리)를 바로 돌린 뒤 식별값을 지우고 고객 행에는 deleted_at 만 기록한다.
// 이 함수는 문의 테이블을 직접 지우지 않는다. 지운 개수를 돌려준다.
export async function deleteContact(wsId: string, contactId: string): Promise<Record<string, number>> {
  const cids = [contactId, ...await mergedIds(wsId, contactId)];
  const counts: Record<string, number> = {};
  const payload = { contact_ids: cids, visibility: "internal" };
  await rpc("emit_event", { p_ws: wsId, p_type: "contact.deleted", p_agg_type: "contact", p_agg_id: contactId, p_actor: { type: "system" }, p_payload: payload });
  await import("@/lib/handlers/register");
  const { dispatchEvent } = await import("@/lib/handlers");
  await dispatchEvent({ id: 0, workspace_id: wsId, type: "contact.deleted", aggregate_type: "contact", aggregate_id: contactId, actor: { type: "system" }, payload, counts } as never);
  const del = async (table: string, col: string, ids: string[], extra?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let n = 0;
    for (let i = 0; i < ids.length; i += 100) {
      let q = db().from(table).delete({ count: "exact" }).in(col, ids.slice(i, i + 100));
      if (extra) q = extra(q);
      const r = await q;
      if (r.error) throw new Error(`${table}: ${r.error.message}`);
      n += r.count ?? 0;
    }
    if (n) counts[table] = (counts[table] ?? 0) + n;
  };
  await del("events", "aggregate_id", cids, (q) => q.neq("type", "contact.deleted")); // 삭제 이벤트는 남긴다(고객 id 만 담았다)
  await del("contact_identities", "contact_id", cids);
  // 행은 지우지 않는다(soft delete). 개인정보인 값만 비우고 deleted_at 을 기록한다. 복구는 문의가 왔을 때 운영자가 deleted_at 을 비워서 한다.
  for (let i = 0; i < cids.length; i += 100) {
    const r = await db().from("contacts").update({ deleted_at: new Date().toISOString(), name: null, memo: null, external_id: null }, { count: "exact" }).in("id", cids.slice(i, i + 100));
    if (r.error) throw new Error(`contacts: ${r.error.message}`);
    counts.contacts_soft_deleted = (counts.contacts_soft_deleted ?? 0) + (r.count ?? 0);
  }
  return counts;
}


// ---------- 활동 한 줄 ----------
// 고객 상세 활동: 문의, 설문 응답, 링크 유입, 받은 발송을 시간순(최신 먼저)으로 합친다. 문의-링크-발송 줄은 crm-data 가 만들어 base 로 넘기고, 설문 응답은 여기서 읽는다.
// svcs 가 비면 전체다. 서비스 필터는 서버에서 건다(끈 서비스의 기록도 남아 있어 보인다).
export const mergeActivity = (...lists: Activity[][]): Activity[] => lists.flat().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
export const byService = (items: Activity[], svcs: ActSvc[]) => (svcs.length ? items.filter((a) => a.svc && svcs.includes(a.svc)) : items);

export async function formActivity(ws: string, contactId: string, L: Locale): Promise<Activity[]> {
  const rows = must(await db().from("form_responses").select("submitted_at,widget_id,forms(title)").eq("workspace_id", ws).eq("contact_id", contactId).eq("draft", false).not("submitted_at", "is", null).order("submitted_at", { ascending: false }).limit(50)) as unknown as
    { submitted_at: string; widget_id: string; forms: { title: string } | { title: string }[] | null }[];
  return rows.map((r) => ({ at: r.submitted_at, kind: "form" as const, svc: "form" as const, text: tr(L, "lead.activity.formResponse"), sub: (Array.isArray(r.forms) ? r.forms[0]?.title : r.forms?.title) || undefined, who: "contact", siteId: r.widget_id }));
}

export async function contactActivity(ws: string, contactId: string, L: Locale, base: Activity[], svcs: ActSvc[] = []): Promise<Activity[]> {
  return byService(mergeActivity(base, await formActivity(ws, contactId, L)), svcs);
}
