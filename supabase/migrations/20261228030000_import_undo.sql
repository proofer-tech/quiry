-- 가져오기 DB 3(티켓 bdc9f3d2, 요구 a1a7919e 번호 27). 계약: docs/import.md 1절. 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. 함수 이름과 인자는 그대로라 예전 앱 코드는 그대로 돈다(반환에 voided_consents 가 더 있다).
-- 선행: 20261228010000_import_consent_ledger.sql, 20261228020000_import_apply.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리는 SQL(이 파일을 쓰는 앱 코드를 먼저 되돌린 뒤):
--   20261223070000 의 cmd_import_undo 를 다시 적용하고,
--   drop function public.cmd_import_undo_preview(uuid, uuid), public.import_undo_check(uuid, imports), public.import_undo_events(imports),
--     public.import_undo_remove(imports), public.import_undo_revert(imports);
--   drop index public.contacts_merged_into_idx, public.contact_identities_contact_idx;

-- 고객을 지울 때 외래 키 확인이 두 표를 고객마다 통째로 훑는다. 색인이 없으면 1만 명 되돌리기가 1분을 넘는다(티켓 b1ac3034).
create index if not exists contacts_merged_into_idx on public.contacts (merged_into) where merged_into is not null;
create index if not exists contact_identities_contact_idx on public.contact_identities (contact_id);

-- 되돌리기와 미리 보기가 함께 쓰는 판정. 모두 읽기만 한다.
-- 이 가져오기가 넣고 아직 되돌리지 않은 동의 이력. import_id 열이 생기기 전에 가져온 것은 meta 로 찾는다.
create or replace function public.import_undo_events(i imports) returns setof consent_events
language sql stable security definer set search_path = public as $$
  select * from consent_events e where e.workspace_id = i.workspace_id and e.undone_at is null
    and (e.import_id = i.id or (e.import_id is null and e.id <= consent_import_legacy_max() and e.meta->>'import_id' = i.id::text))
$$;

-- 지울 새 고객. 메일을 받았거나(받을 예정 포함), 대화나 응답이 있거나, 동의하거나 철회했거나, 사람이 고친 고객과
-- 합쳐진 고객, 기기가 붙은 고객은 남긴다. 사람이 고쳤는지는 imported 가 아닌 contact.* 이벤트로 본다.
-- 되돌리지 않은 다른 가져오기가 값을 채운 고객도 남긴다(import_contacts 의 filled, undraft. same 은 쓴 값이 없어 세지 않는다).
create or replace function public.import_undo_remove(i imports) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x.id), '{}') from contacts x where x.import_id = i.id and x.merged_into is null
    and not exists (select 1 from contacts y where y.merged_into = x.id)
    and not exists (select 1 from devices d where d.contact_id = x.id)
    and not exists (select 1 from conversations v where v.contact_id = x.id
      and (v.import_id is distinct from i.id or exists (select 1 from messages m where m.conversation_id = v.id and m.import_id is distinct from i.id)))
    and not exists (select 1 from form_responses r where r.contact_id = x.id and not r.draft and r.import_id is distinct from i.id)
    and not exists (select 1 from send_recipients s where s.contact_id = x.id and s.status in ('queued', 'sending', 'sent'))
    and not exists (select 1 from consent_events c where c.workspace_id = i.workspace_id and c.contact_id = x.id and c.undone_at is null
      and c.id not in (select id from import_undo_events(i)))
    and not exists (select 1 from import_contacts k join imports o on o.id = k.import_id
      where k.contact_id = x.id and k.import_id <> i.id and k.outcome in ('filled', 'undraft') and o.status <> 'undone')
    and not exists (select 1 from events e where e.aggregate_type = 'contact' and e.aggregate_id = x.id
      and e.type in ('contact.updated', 'contact.tags_changed', 'contact.fields_changed', 'contact.send_pref_changed')
      and coalesce(e.payload->>'imported', '') <> 'true')
$$;

-- 값이 돌아갈 이미 있던 고객. 바뀐 것이 없던 고객(import_contacts 의 same)은 세지 않는다.
create or replace function public.import_undo_revert(i imports) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(c.id), '{}') from import_changes h join contacts c on c.id = h.contact_id
    where h.import_id = i.id and c.import_id is distinct from i.id
      and not exists (select 1 from import_contacts k where k.import_id = i.id and k.contact_id = c.id and k.outcome = 'same')
$$;

-- 되돌릴 수 있는 가져오기인지. 동의를 되돌리려면 term.write 도 있어야 한다.
create or replace function public.import_undo_check(p_account uuid, i imports) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if i.id is null then raise exception 'import_not_found'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  if i.status = 'undone' then raise exception 'import_already_undone'; end if;
  if now() - coalesce(i.applied_at, i.created_at) > interval '24 hours' then raise exception 'import_undo_expired'; end if;
  if exists (select 1 from import_undo_events(i)) and not account_has_permission(p_account, i.workspace_id, 'term.write') then
    raise exception 'forbidden:term.write';
  end if;
end $$;

create or replace function public.cmd_import_undo_preview(p_account uuid, p_import uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i imports; v_remove int;
begin
  select * into i from imports where id = p_import;
  perform import_undo_check(p_account, i);
  v_remove := cardinality(import_undo_remove(i));
  return jsonb_build_object('remove_contacts', v_remove,
    'keep_contacts', (select count(*) from contacts where import_id = i.id) - v_remove,
    'revert_contacts', cardinality(import_undo_revert(i)),
    'void_consents', (select count(*) from import_undo_events(i)));
end $$;

-- 요청 하나로 끝내는 함수라 API 역할의 기본 statement_timeout(8초)으로는 큰 가져오기를 되돌리지 못한다. PostgREST 가 함수의 설정을 호출 전에 적용한다
create or replace function public.cmd_import_undo(p_account uuid, p_import uuid) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  i imports; r record; c contacts; k text; v_remove uuid[]; v_revert uuid[]; v_ids bigint[]; v_memo text; v_add text; p int;
  n_msg int; n_conv int := 0; n_con int := 0; k_conv int := 0; k_con int := 0; n_resp int := 0; n_links int := 0; n_vals int := 0; n_sites int := 0; n_tags int := 0; n_defs int := 0; n_off int := 0; n_void int := 0;
  v_actor jsonb := jsonb_build_object('type', 'operator', 'id', p_account);
begin
  select * into i from imports where id = p_import for update;
  perform import_undo_check(p_account, i);
  -- 새 고객을 잠근 뒤 판정한다. 그 사이 대화나 응답이 붙지 않는다.
  perform 1 from contacts where import_id = i.id for update;
  v_remove := import_undo_remove(i);
  v_revert := import_undo_revert(i);

  -- 동의: 지우지 않고 되돌린 시각을 채운 뒤 남은 이력으로 상태를 다시 계산한다. 약관 항목과 문구는 남긴다.
  select coalesce(array_agg(id), '{}') into v_ids from import_undo_events(i);
  perform set_config('quiry.import_undo', '1', true);
  perform set_config('quiry.consent_cmd', '1', true);
  update consent_events set undone_at = now() where id = any(v_ids);
  get diagnostics n_void = row_count;
  perform set_config('quiry.import_undo', '', true);
  perform set_config('quiry.consent_cmd', '', true);
  -- 고객과 항목마다 한 번 다시 계산하고, 되돌린 이력마다 이벤트를 낸다. 상태를 jsonb 에 쌓으면 건수의 제곱으로 느려진다
  with s as materialized (
    select x.contact_id, x.item_id, coalesce(consent_recompute(i.workspace_id, x.contact_id, x.item_id), 'none') as status
    from (select distinct contact_id, item_id from consent_events where id = any(v_ids)) x
  )
  select count(emit_event(i.workspace_id, 'consent.voided', 'contact', q.contact_id, v_actor,
      jsonb_build_object('item_id', q.item_id, 'event_id', q.id, 'import_id', i.id, 'status', q.status, 'imported', true, 'visibility', 'internal')))
    into p
    from (select e.id, e.contact_id, e.item_id, s.status from consent_events e join s using (contact_id, item_id) where e.id = any(v_ids) order by e.id) q;

  -- 이미 있던 고객: 가져오기가 바꾼 값만, 지금도 그 값일 때 이전 값으로 돌린다. 임시 저장은 값이 비면 트리거가 되돌린다.
  for r in select * from import_changes where import_id = i.id loop
    select * into c from contacts where id = r.contact_id for update;
    if c.id is null or c.import_id = i.id then continue; end if;
    -- 메모: 가져온 뒤 그대로면 이전 값, 사람이 글을 더했으면 덧붙인 부분만 뺀다.
    v_memo := c.memo;
    v_add := r.after->>'memo_added';
    if c.memo is not distinct from r.after->>'memo' then
      v_memo := r.before->>'memo';
    elsif v_add is not null then
      v_memo := E'\n' || replace(coalesce(c.memo, ''), E'\r', '');
      p := position(E'\n' || v_add in v_memo);
      if p > 0 then
        v_memo := substr(v_memo, 1, p - 1) || substr(v_memo, p + length(v_add) + 1);
        v_memo := nullif(case when left(v_memo, 1) = E'\n' then substr(v_memo, 2) else v_memo end, '');
      else
        v_memo := c.memo;
      end if;
    end if;
    update contacts set
      name = case when name is not distinct from r.after->>'name' then r.before->>'name' else name end,
      memo = v_memo,
      external_id = case when external_id is not distinct from r.after->>'external_id' then r.before->>'external_id' else external_id end
    where id = c.id;
    delete from contact_identities where id = any(r.added_identities) and verified_at is null;
    -- 발송 메일 안 받음: 가져오기가 끈 고객만, 지금도 그 시각 그대로일 때 되돌린다
    if r.after->>'mail_off' is not null then
      update contacts set send_mail_off_at = (r.before->>'mail_off')::timestamptz, send_mail_off_via = null
        where id = c.id and send_mail_off_at = (r.after->>'mail_off')::timestamptz;
      if found then n_off := n_off + 1; end if;
    end if;
    -- 필드 값: 지금 값이 가져오기가 쓴 값과 같을 때만 이전 값으로(없었으면 지운다). 사람이 고친 값은 가져온 표시만 뗀다
    for k in select jsonb_object_keys(coalesce(r.after->'fields', '{}'::jsonb)) loop
      if exists (select 1 from contact_field_values where contact_id = c.id and field_id = k::uuid and value = r.after->'fields'->>k) then
        if r.before->'fields'->>k is null then delete from contact_field_values where contact_id = c.id and field_id = k::uuid;
        else update contact_field_values set value = r.before->'fields'->>k, import_id = null, updated_at = now() where contact_id = c.id and field_id = k::uuid;
        end if;
      end if;
    end loop;
    update contact_field_values set import_id = null where contact_id = c.id and import_id = i.id;
  end loop;

  -- 가져오기가 단 태그, 이은 사이트, 쓴 필드 값. 남는 새 고객의 것은 그대로 둔다. 그 다음 아무도 안 쓰는 새 태그와 새 필드
  delete from contact_tag_links where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_links = row_count;
  delete from contact_sites where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_sites = row_count;
  delete from contact_field_values where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_vals = row_count;
  with d as (delete from contact_tags t where t.import_id = i.id and not exists (select 1 from contact_tag_links l where l.tag_id = t.id) returning 1) select count(*) into n_tags from d;
  with d as (delete from contact_field_defs f where f.import_id = i.id and not exists (select 1 from contact_field_values v where v.field_id = f.id) returning 1) select count(*) into n_defs from d;

  delete from form_responses where import_id = i.id;
  get diagnostics n_resp = row_count;
  delete from messages where import_id = i.id;
  get diagnostics n_msg = row_count;
  with d as (delete from conversations v where v.import_id = i.id and not exists (select 1 from messages m where m.conversation_id = v.id) returning 1)
    select count(*) into n_conv from d;
  select count(*) into k_conv from conversations where import_id = i.id;
  delete from contacts where id = any(v_remove);
  get diagnostics n_con = row_count;
  select count(*) into k_con from contacts where import_id = i.id;

  update imports set status = 'undone', undone_at = now() where id = i.id;
  perform emit_event(i.workspace_id, 'import.undone', 'import', i.id, v_actor,
    jsonb_build_object('import_id', i.id, 'kind', i.kind, 'removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg,
      'reverted_contacts', cardinality(v_revert), 'kept_contacts', k_con, 'kept_conversations', k_conv, 'voided_consents', n_void, 'visibility', 'internal',
      'removed_tag_links', n_links, 'removed_sites', n_sites, 'removed_field_values', n_vals, 'removed_tags', n_tags, 'removed_fields', n_defs, 'reverted_mail_off', n_off)
      || case when i.kind = 'form_responses' then jsonb_build_object('form_id', i.form_id, 'removed_responses', n_resp) else '{}'::jsonb end);
  return jsonb_build_object('removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg, 'reverted_contacts', cardinality(v_revert), 'kept_contacts', k_con, 'kept_conversations', k_conv,
    'removed_tag_links', n_links, 'removed_sites', n_sites, 'removed_field_values', n_vals, 'removed_tags', n_tags, 'removed_fields', n_defs, 'reverted_mail_off', n_off, 'voided_consents', n_void);
end $$;

revoke all on function public.import_undo_events(imports) from public, anon, authenticated;
grant execute on function public.import_undo_events(imports) to service_role;
revoke all on function public.import_undo_remove(imports) from public, anon, authenticated;
grant execute on function public.import_undo_remove(imports) to service_role;
revoke all on function public.import_undo_revert(imports) from public, anon, authenticated;
grant execute on function public.import_undo_revert(imports) to service_role;
revoke all on function public.import_undo_check(uuid, imports) from public, anon, authenticated;
grant execute on function public.import_undo_check(uuid, imports) to service_role;
revoke all on function public.cmd_import_undo_preview(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cmd_import_undo_preview(uuid, uuid) to service_role;
revoke all on function public.cmd_import_undo(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cmd_import_undo(uuid, uuid) to service_role;
