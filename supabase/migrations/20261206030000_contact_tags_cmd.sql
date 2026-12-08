-- 고객 태그와 추가 필드 쓰기 경로(docs/contact-tags.md 2절, 3절, 요구 38d2f150). 모든 쓰기는 이 cmd_* 함수가 이벤트와 함께 한 트랜잭션에서 한다.
-- 선행 마이그레이션: 20261206020000_contact_tags.sql(테이블과 contact_sites). 이 함수들은 contact_sites 로 사이트 범위를 판정한다.
-- 적용 순서: 이 마이그레이션을 src/lib/contact-tags.ts 와 그것을 부르는 코드보다 먼저 적용한다. 운영 적용은 사람 승인 뒤에 한다.
-- 권한: 앱이 계정을 p_account 로 넘기고 함수가 판정한다(없으면 'forbidden:<키>'). 서버 키(service_role)만 부를 수 있다.
-- 거절 코드: forbidden:<키>, not_found, out_of_scope(사이트 범위 밖 고객), locked(Free 한도로 잠긴 고객), name_taken, invalid_name, invalid_kind, invalid_value:<필드 이름>, kind_in_use
-- 되돌리기: 아래 함수를 모두 drop 한다(drop function public.cmd_contact_tag_create(uuid, uuid, text) 등 이름 뒤에 인자 형을 적는다).

-- 값 검증(종류별). 값은 문자열로 저장하고 종류로 검증한다.
create or replace function public.contact_field_valid(p_kind text, p_options text[], p_value text) returns boolean
language plpgsql immutable as $$
begin
  if char_length(p_value) > 2000 then return false; end if;
  case p_kind
    when 'text' then return true;
    when 'number' then return p_value ~ '^-?[0-9]+(\.[0-9]+)?$';
    when 'date' then
      if p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
      return to_char(p_value::date, 'YYYY-MM-DD') = p_value;
    when 'select' then return p_value = any (coalesce(p_options, '{}'));
    when 'link' then return p_value ~* '^https?://[^[:space:]]+$';
    else return false;
  end case;
exception when others then return false;
end $$;

-- 고객 한 명에 달고 빼거나 값을 쓸 수 있는가: 권한(사이트 범위 포함), 같은 워크스페이스, 잠기지 않음
create or replace function public.contact_edit_check(p_account uuid, p_ws uuid, p_contact uuid) returns void
language plpgsql stable security definer set search_path = public as $$
declare v_locked timestamptz;
begin
  if not account_has_permission(p_account, p_ws, 'contact.edit') then raise exception 'forbidden:contact.edit'; end if;
  select locked_at into v_locked from contacts where id = p_contact and workspace_id = p_ws and merged_into is null;
  if not found then raise exception 'not_found'; end if;
  if not (account_has_site_permission(p_account, p_ws, null, array['contact.edit'])
    or exists (select 1 from contact_sites s where s.contact_id = p_contact and account_has_site_permission(p_account, p_ws, s.widget_id, array['contact.edit']))) then
    raise exception 'out_of_scope';
  end if;
  if v_locked is not null then raise exception 'locked'; end if;
end $$;

-- 고객의 지금 태그 이름과 필드 값(이름 키). contact.updated payload 에 싣는다. 지운 필드는 뺀다.
create or replace function public.contact_tag_field_snapshot(p_contact uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tags', coalesce((select jsonb_agg(t.name order by lower(t.name)) from contact_tag_links l join contact_tags t on t.id = l.tag_id where l.contact_id = p_contact), '[]'::jsonb),
    'fields', coalesce((select jsonb_object_agg(d.name, v.value) from contact_field_values v join contact_field_defs d on d.id = v.field_id
      where v.contact_id = p_contact and d.deleted_at is null), '{}'::jsonb))
$$;

-- 태그 만들기. 대소문자만 다른 이름이 있으면 그 태그를 돌려준다(created: false). 색은 워크스페이스의 다음 차례.
create or replace function public.contact_tag_ensure(p_account uuid, p_ws uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_name text := btrim(p_name); v_t contact_tags; v_colors text[] := array['sky','teal','violet','yellow','pink','orange','green','red','blue','gray']; v_n int;
begin
  if v_name is null or char_length(v_name) not between 1 and 40 then raise exception 'invalid_name'; end if;
  select * into v_t from contact_tags where workspace_id = p_ws and lower(name) = lower(v_name);
  if found then return jsonb_build_object('id', v_t.id, 'name', v_t.name, 'color', v_t.color, 'created', false); end if;
  perform pg_advisory_xact_lock(hashtext('contact_tag:' || p_ws::text));
  select * into v_t from contact_tags where workspace_id = p_ws and lower(name) = lower(v_name);
  if found then return jsonb_build_object('id', v_t.id, 'name', v_t.name, 'color', v_t.color, 'created', false); end if;
  select count(*) into v_n from contact_tags where workspace_id = p_ws;
  insert into contact_tags (workspace_id, name, color) values (p_ws, v_name, v_colors[1 + v_n % array_length(v_colors, 1)]) returning * into v_t;
  perform emit_event(p_ws, 'contact_tag.created', 'workspace', p_ws, jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('tag_id', v_t.id, 'name', v_t.name, 'color', v_t.color, 'visibility', 'internal'));
  return jsonb_build_object('id', v_t.id, 'name', v_t.name, 'color', v_t.color, 'created', true);
end $$;

create or replace function public.cmd_contact_tag_create(p_account uuid, p_ws uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not account_has_permission(p_account, p_ws, 'contact.edit') then raise exception 'forbidden:contact.edit'; end if;
  return contact_tag_ensure(p_account, p_ws, p_name);
end $$;

-- 이름과 색 바꾸기(null 은 그대로). 다른 태그와 이름이 겹치면 name_taken.
create or replace function public.cmd_contact_tag_update(p_account uuid, p_ws uuid, p_id uuid, p_name text, p_color text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t contact_tags; v_old contact_tags; v_name text := btrim(p_name);
begin
  if not account_has_permission(p_account, p_ws, 'contact.edit') then raise exception 'forbidden:contact.edit'; end if;
  select * into v_old from contact_tags where id = p_id and workspace_id = p_ws for update;
  if not found then raise exception 'not_found'; end if;
  if p_name is not null and char_length(v_name) not between 1 and 40 then raise exception 'invalid_name'; end if;
  if p_color is not null and p_color not in ('sky','teal','violet','yellow','pink','orange','green','red','blue','gray') then raise exception 'invalid_value:color'; end if;
  if v_name is not null and exists (select 1 from contact_tags where workspace_id = p_ws and lower(name) = lower(v_name) and id <> p_id) then raise exception 'name_taken'; end if;
  update contact_tags set name = coalesce(v_name, name), color = coalesce(p_color, color) where id = p_id returning * into v_t;
  perform emit_event(p_ws, 'contact_tag.updated', 'workspace', p_ws, jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('tag_id', p_id, 'before', jsonb_build_object('name', v_old.name, 'color', v_old.color),
      'after', jsonb_build_object('name', v_t.name, 'color', v_t.color), 'visibility', 'internal'));
  return jsonb_build_object('id', v_t.id, 'name', v_t.name, 'color', v_t.color);
end $$;

-- 합치기: from 의 연결을 into 로 옮기고 from 을 지운다
create or replace function public.cmd_contact_tag_merge(p_account uuid, p_ws uuid, p_from uuid, p_into uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_f contact_tags; v_i contact_tags; v_n int;
begin
  if not account_has_permission(p_account, p_ws, 'contact.edit') then raise exception 'forbidden:contact.edit'; end if;
  if p_from = p_into then raise exception 'invalid_value:into'; end if;
  select * into v_f from contact_tags where id = p_from and workspace_id = p_ws for update;
  select * into v_i from contact_tags where id = p_into and workspace_id = p_ws for update;
  if v_f.id is null or v_i.id is null then raise exception 'not_found'; end if;
  insert into contact_tag_links (contact_id, tag_id, workspace_id)
    select contact_id, p_into, workspace_id from contact_tag_links where tag_id = p_from on conflict do nothing;
  get diagnostics v_n = row_count;
  delete from contact_tags where id = p_from;
  perform emit_event(p_ws, 'contact_tag.merged', 'workspace', p_ws, jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('from', jsonb_build_object('id', p_from, 'name', v_f.name), 'into', jsonb_build_object('id', p_into, 'name', v_i.name), 'moved', v_n, 'visibility', 'internal'));
  return v_n;
end $$;

-- 지우기: 연결만 지워지고 고객은 남는다
create or replace function public.cmd_contact_tag_delete(p_account uuid, p_ws uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_t contact_tags; v_n int;
begin
  if not account_has_permission(p_account, p_ws, 'contact.edit') then raise exception 'forbidden:contact.edit'; end if;
  select * into v_t from contact_tags where id = p_id and workspace_id = p_ws for update;
  if not found then raise exception 'not_found'; end if;
  select count(*) into v_n from contact_tag_links where tag_id = p_id;
  delete from contact_tags where id = p_id;
  perform emit_event(p_ws, 'contact_tag.deleted', 'workspace', p_ws, jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('tag_id', p_id, 'name', v_t.name, 'contacts', v_n, 'visibility', 'internal'));
end $$;

-- 고객 여러 명에 달고 뺀다. p_add 는 이름(없으면 만든다), p_remove 는 태그 id. 한 명이라도 범위 밖이거나 잠겼으면 전체를 거절한다.
-- 바뀐 고객마다 contact.tags_changed 와 contact.updated 를 하나씩 남긴다. 바뀐 고객 수를 돌려준다.
create or replace function public.cmd_contact_tags_apply(p_account uuid, p_ws uuid, p_contacts uuid[], p_add text[], p_remove uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_c uuid; v_name text; v_t jsonb; v_ids uuid[] := '{}'; v_names jsonb := '{}'::jsonb; v_added jsonb; v_removed jsonb; v_changed int := 0; v_actor jsonb := jsonb_build_object('type','operator','id',p_account);
begin
  if not account_has_permission(p_account, p_ws, 'contact.edit') then raise exception 'forbidden:contact.edit'; end if;
  if coalesce(array_length(p_contacts, 1), 0) = 0 or coalesce(array_length(p_contacts, 1), 0) > 1000 then raise exception 'invalid_value:contacts'; end if;
  foreach v_c in array p_contacts loop perform contact_edit_check(p_account, p_ws, v_c); end loop;
  foreach v_name in array coalesce(p_add, '{}') loop
    v_t := contact_tag_ensure(p_account, p_ws, v_name);
    if not (v_ids @> array[(v_t->>'id')::uuid]) then v_ids := v_ids || (v_t->>'id')::uuid; end if;
  end loop;
  if exists (select 1 from unnest(coalesce(p_remove, '{}')) r where not exists (select 1 from contact_tags t where t.id = r and t.workspace_id = p_ws)) then raise exception 'not_found'; end if;
  foreach v_c in array (select array_agg(distinct x) from unnest(p_contacts) x) loop
    with a as (
      insert into contact_tag_links (contact_id, tag_id, workspace_id) select v_c, t, p_ws from unnest(v_ids) t
      on conflict do nothing returning tag_id),
    r as (
      delete from contact_tag_links where contact_id = v_c and tag_id = any (coalesce(p_remove, '{}')) and tag_id <> all (v_ids) returning tag_id)
    select
      coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name)) from a join contact_tags t on t.id = a.tag_id), '[]'::jsonb),
      coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name)) from r join contact_tags t on t.id = r.tag_id), '[]'::jsonb)
    into v_added, v_removed;
    if jsonb_array_length(v_added) + jsonb_array_length(v_removed) > 0 then
      v_changed := v_changed + 1;
      perform emit_event(p_ws, 'contact.tags_changed', 'contact', v_c, v_actor,
        jsonb_build_object('contact_id', v_c, 'added', v_added, 'removed', v_removed, 'visibility', 'internal'));
      perform emit_event(p_ws, 'contact.updated', 'contact', v_c, v_actor,
        jsonb_build_object('contact_id', v_c, 'fields', jsonb_build_array('tags'), 'visibility', 'internal') || contact_tag_field_snapshot(v_c));
    end if;
  end loop;
  return jsonb_build_object('changed', v_changed, 'tags', (select coalesce(jsonb_agg(contact_tag_ensure(p_account, p_ws, n)), '[]'::jsonb) from unnest(coalesce(p_add, '{}')) n));
end $$;

-- ---- 필드 정의 ----
create or replace function public.cmd_contact_field_create(p_account uuid, p_ws uuid, p_name text, p_kind text, p_options text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_name text := btrim(p_name); v_d contact_field_defs;
begin
  if not account_has_permission(p_account, p_ws, 'workspace.settings') then raise exception 'forbidden:workspace.settings'; end if;
  if v_name is null or char_length(v_name) not between 1 and 40 then raise exception 'invalid_name'; end if;
  if p_kind is null or p_kind not in ('text','number','date','select','link') then raise exception 'invalid_kind'; end if;
  if p_kind = 'select' and coalesce(array_length(p_options, 1), 0) = 0 then raise exception 'invalid_value:options'; end if;
  if exists (select 1 from contact_field_defs where workspace_id = p_ws and lower(name) = lower(v_name) and deleted_at is null) then raise exception 'name_taken'; end if;
  insert into contact_field_defs (workspace_id, name, kind, options, position)
  values (p_ws, v_name, p_kind, case when p_kind = 'select' then p_options end,
    coalesce((select max(position) + 1 from contact_field_defs where workspace_id = p_ws and deleted_at is null), 0))
  returning * into v_d;
  perform emit_event(p_ws, 'contact_field.created', 'workspace', p_ws, jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('field_id', v_d.id, 'name', v_d.name, 'kind', v_d.kind, 'visibility', 'internal'));
  return jsonb_build_object('id', v_d.id, 'name', v_d.name, 'kind', v_d.kind, 'options', v_d.options, 'position', v_d.position);
end $$;

-- 편집: 이름, 종류, 선택지(null 은 그대로). 종류나 선택지를 바꿔 기존 값이 틀려지면 kind_in_use 로 거절한다.
create or replace function public.cmd_contact_field_update(p_account uuid, p_ws uuid, p_id uuid, p_name text, p_kind text, p_options text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_old contact_field_defs; v_d contact_field_defs; v_name text := btrim(p_name); v_kind text; v_opts text[];
begin
  if not account_has_permission(p_account, p_ws, 'workspace.settings') then raise exception 'forbidden:workspace.settings'; end if;
  select * into v_old from contact_field_defs where id = p_id and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if p_name is not null and char_length(v_name) not between 1 and 40 then raise exception 'invalid_name'; end if;
  v_kind := coalesce(p_kind, v_old.kind);
  if v_kind not in ('text','number','date','select','link') then raise exception 'invalid_kind'; end if;
  v_opts := case when v_kind = 'select' then coalesce(p_options, v_old.options) end;
  if v_kind = 'select' and coalesce(array_length(v_opts, 1), 0) = 0 then raise exception 'invalid_value:options'; end if;
  if v_name is not null and exists (select 1 from contact_field_defs where workspace_id = p_ws and lower(name) = lower(v_name) and deleted_at is null and id <> p_id) then raise exception 'name_taken'; end if;
  if exists (select 1 from contact_field_values v where v.field_id = p_id and not contact_field_valid(v_kind, v_opts, v.value)) then raise exception 'kind_in_use'; end if;
  update contact_field_defs set name = coalesce(v_name, name), kind = v_kind, options = v_opts where id = p_id returning * into v_d;
  perform emit_event(p_ws, 'contact_field.updated', 'workspace', p_ws, jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('field_id', p_id, 'before', jsonb_build_object('name', v_old.name, 'kind', v_old.kind, 'options', v_old.options),
      'after', jsonb_build_object('name', v_d.name, 'kind', v_d.kind, 'options', v_d.options), 'visibility', 'internal'));
  return jsonb_build_object('id', v_d.id, 'name', v_d.name, 'kind', v_d.kind, 'options', v_d.options, 'position', v_d.position);
end $$;

-- 순서: 지워지지 않은 필드 id 를 원하는 순서로 넘긴다(빠진 것은 뒤에 현재 순서대로)
create or replace function public.cmd_contact_field_reorder(p_account uuid, p_ws uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not account_has_permission(p_account, p_ws, 'workspace.settings') then raise exception 'forbidden:workspace.settings'; end if;
  update contact_field_defs d set position = o.rn - 1 from (
    select id, row_number() over (order by coalesce(array_position(p_ids, id), 2147483647), position, created_at) rn
    from contact_field_defs where workspace_id = p_ws and deleted_at is null) o
  where d.id = o.id;
end $$;

create or replace function public.cmd_contact_field_delete(p_account uuid, p_ws uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_d contact_field_defs;
begin
  if not account_has_permission(p_account, p_ws, 'workspace.settings') then raise exception 'forbidden:workspace.settings'; end if;
  update contact_field_defs set deleted_at = now() where id = p_id and workspace_id = p_ws and deleted_at is null returning * into v_d;
  if not found then raise exception 'not_found'; end if;
  perform emit_event(p_ws, 'contact_field.deleted', 'workspace', p_ws, jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('field_id', p_id, 'name', v_d.name, 'visibility', 'internal'));
end $$;

-- 되돌리기: 24시간 안에만. 같은 이름의 살아 있는 필드가 생겼으면 name_taken.
create or replace function public.cmd_contact_field_restore(p_account uuid, p_ws uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_d contact_field_defs;
begin
  if not account_has_permission(p_account, p_ws, 'workspace.settings') then raise exception 'forbidden:workspace.settings'; end if;
  select * into v_d from contact_field_defs where id = p_id and workspace_id = p_ws and deleted_at > now() - interval '24 hours' for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from contact_field_defs where workspace_id = p_ws and lower(name) = lower(v_d.name) and deleted_at is null) then raise exception 'name_taken'; end if;
  update contact_field_defs set deleted_at = null, position = coalesce((select max(position) + 1 from contact_field_defs where workspace_id = p_ws and deleted_at is null), 0)
    where id = p_id returning * into v_d;
  perform emit_event(p_ws, 'contact_field.restored', 'workspace', p_ws, jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('field_id', p_id, 'name', v_d.name, 'visibility', 'internal'));
  return jsonb_build_object('id', v_d.id, 'name', v_d.name, 'kind', v_d.kind, 'options', v_d.options, 'position', v_d.position);
end $$;

-- 고객 필드 값 쓰기. p_values 는 {필드 id: 값}이고 null 이나 빈 문자열은 값을 지운다. 틀린 값은 invalid_value:<필드 이름> 으로 전체를 거절한다.
create or replace function public.cmd_contact_fields_set(p_account uuid, p_ws uuid, p_contact uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text; v text; d contact_field_defs; v_old text; v_changes jsonb := '[]'::jsonb; v_actor jsonb := jsonb_build_object('type','operator','id',p_account);
begin
  perform contact_edit_check(p_account, p_ws, p_contact);
  if p_values is null or jsonb_typeof(p_values) <> 'object' then raise exception 'invalid_value:values'; end if;
  for k, v in select key, case when jsonb_typeof(value) = 'null' then null else btrim(value #>> '{}') end from jsonb_each(p_values) loop
    select * into d from contact_field_defs where id = k::uuid and workspace_id = p_ws and deleted_at is null;
    if not found then raise exception 'not_found'; end if;
    select value into v_old from contact_field_values where contact_id = p_contact and field_id = d.id;
    if coalesce(v, '') = '' then
      if v_old is not null then
        delete from contact_field_values where contact_id = p_contact and field_id = d.id;
        v_changes := v_changes || jsonb_build_object('field_id', d.id, 'name', d.name, 'before', v_old, 'after', null);
      end if;
    else
      if not contact_field_valid(d.kind, d.options, v) then raise exception 'invalid_value:%', d.name; end if;
      if v_old is distinct from v then
        insert into contact_field_values (contact_id, field_id, workspace_id, value) values (p_contact, d.id, p_ws, v)
        on conflict (contact_id, field_id) do update set value = excluded.value, updated_at = now();
        v_changes := v_changes || jsonb_build_object('field_id', d.id, 'name', d.name, 'before', v_old, 'after', v);
      end if;
    end if;
  end loop;
  if jsonb_array_length(v_changes) > 0 then
    perform emit_event(p_ws, 'contact.fields_changed', 'contact', p_contact, v_actor,
      jsonb_build_object('contact_id', p_contact, 'changes', v_changes, 'visibility', 'internal'));
    perform emit_event(p_ws, 'contact.updated', 'contact', p_contact, v_actor,
      jsonb_build_object('contact_id', p_contact, 'fields', jsonb_build_array('fields'), 'visibility', 'internal') || contact_tag_field_snapshot(p_contact));
  end if;
  return jsonb_build_object('changed', jsonb_array_length(v_changes));
end $$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'cmd\_contact\_tag%' or p.proname like 'cmd\_contact\_field%' or p.proname in ('contact_field_valid','contact_edit_check','contact_tag_field_snapshot','contact_tag_ensure'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
