-- 고객 번호(external_id)가 있는 고객을 번호 없는 고객에 병합하면 contacts_external_idx 중복으로 실패하던 문제.
-- 이 인덱스는 병합된 고객(merged_into)을 빼므로, 원래 고객을 먼저 병합된 것으로 표시하고 번호를 옮긴다.
-- draft 를 같은 문장에서 정하는 이유: 두 고객의 수가 함께 바뀌어야 연락처 한도 잠금(contacts_unlock)이 병합 중간의 수를 보고 켜지거나 풀리지 않는다.
create or replace function public.merge_contacts_internal(p_from uuid, p_into uuid, p_actor jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare f contacts; t contacts;
begin
  if p_from = p_into then return; end if;
  select * into f from contacts where id = p_from for update;
  select * into t from contacts where id = p_into for update;
  if f.id is null or t.id is null or f.workspace_id <> t.workspace_id then raise exception 'contact_not_found'; end if;
  update conversations set contact_id = t.id where contact_id = f.id;
  update messages set sender_contact_id = t.id where sender_contact_id = f.id;
  update devices set contact_id = t.id where contact_id = f.id;
  -- 같은 값 연락처는 확인된 쪽을 남긴다
  update contact_identities ti set verified_at = coalesce(ti.verified_at, fi.verified_at)
    from contact_identities fi where fi.contact_id = f.id and ti.contact_id = t.id and fi.kind = ti.kind and fi.value = ti.value;
  delete from contact_identities fi using contact_identities ti
    where fi.contact_id = f.id and ti.contact_id = t.id and fi.kind = ti.kind and fi.value = ti.value;
  update contact_identities set contact_id = t.id where contact_id = f.id;
  update contacts set merged_into = case when id = f.id then t.id else merged_into end,
    draft = case when id = t.id then contact_is_draft(id, coalesce(t.name, f.name), coalesce(t.external_id, f.external_id)) else draft end
    where id in (f.id, t.id);
  update contacts set name = coalesce(t.name, f.name), memo = concat_ws(E'\n', t.memo, f.memo),
    external_id = coalesce(t.external_id, f.external_id), last_seen_at = greatest(t.last_seen_at, f.last_seen_at) where id = t.id;
  update contacts set external_id = null where id = f.id;
  perform emit_event(t.workspace_id, 'contact.merged', 'contact', t.id, p_actor,
    jsonb_build_object('from_contact_id', f.id, 'into_contact_id', t.id, 'visibility', 'internal'));
end $$;
revoke all on function public.merge_contacts_internal(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.merge_contacts_internal(uuid, uuid, jsonb) to service_role;
