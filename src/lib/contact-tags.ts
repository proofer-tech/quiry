import { db, must, rpc } from "@/lib/db";

// 고객 태그와 추가 필드(docs/contact-tags.md). 읽기는 서버 키로 직접, 쓰기는 모두 cmd_* RPC 로 한다.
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
