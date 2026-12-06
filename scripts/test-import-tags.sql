-- 고객 가져오기의 태그, 필드 값, 사이트 연결, 새 태그와 새 필드, 되돌리기 시험. 기초 테이블은 뼈대로 만든다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), plan text default 'partner');
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, show_in_app boolean, page_slug text, created_at timestamptz default now(), unique (id, workspace_id));
create table memberships (workspace_id uuid, account_id uuid);
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, memo text, external_id text, merged_into uuid, locked_at timestamptz,
  last_seen_at timestamptz, created_at timestamptz default now());
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, verified_at timestamptz, unique (workspace_id, kind, value));
create table devices (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, last_active_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid, page_url text,
  last_message_at timestamptz, last_message_preview text, last_message_sender text, operator_unread_count int default 0, contact_unread_count int default 0,
  contact_last_read_at timestamptz, status text default 'open', created_at timestamptz default now());
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid, conversation_id uuid, sender_type text, sender_contact_id uuid, sender_account_id uuid,
  kind text default 'message', body text, created_at timestamptz default now());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_type text, aggregate_id uuid, payload jsonb, created_at timestamptz default now());
create function preview(t text) returns text language sql as $$ select left(t, 80) $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_type, aggregate_id, payload) values (ws, t, at, aid, p) $$;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
create function account_has_permission(a uuid, w uuid, k text) returns boolean language sql as $$ select true $$;
create table forms (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, title text);
create table form_responses (id uuid primary key default gen_random_uuid(), form_id uuid, workspace_id uuid, widget_id uuid, answers jsonb, draft boolean, submitted_at timestamptz,
  contact_id uuid, contact_verified boolean, conversation_id uuid);
\i supabase/migrations/20261201070000_data_import.sql
alter table imports add column form_id uuid; alter table form_responses add column import_id uuid; alter table imports drop constraint if exists imports_kind_check;
\i supabase/migrations/20261206020000_contact_tags.sql
\i supabase/migrations/20261206030000_contact_tags_cmd.sql
\i supabase/migrations/20261206040000_import_tags_fields.sql

do $$
declare
  w uuid; s1 uuid; s2 uuid; a uuid; old uuid; imp uuid; imp2 uuid; r jsonb; f_job uuid; f_grade uuid; f_new uuid; t_old uuid; cid uuid; n int;
  ops jsonb;
begin
  insert into accounts default values returning id into a;
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id) values (w) returning id into s1;
  insert into widgets (workspace_id) values (w) returning id into s2;
  -- 기존 필드 둘(텍스트, 숫자), 기존 태그 하나
  f_job := (cmd_contact_field_create(a, w, '직책', 'text', null)->>'id')::uuid;
  f_grade := (cmd_contact_field_create(a, w, '등급', 'number', null)->>'id')::uuid;
  t_old := (cmd_contact_tag_create(a, w, '기존')->>'id')::uuid;
  -- 이미 있는 고객: 기존 태그, 직책 값, 사이트 s2 연결
  insert into contacts (workspace_id, name) values (w, '박기존') returning id into old;
  insert into contact_tag_links (contact_id, tag_id, workspace_id) values (old, t_old, w);
  insert into contact_field_values (contact_id, field_id, workspace_id, value) values (old, f_job, w, '개발자');
  insert into contact_sites (contact_id, widget_id, workspace_id) values (old, s2, w);

  imp := cmd_import_begin(a, w, 'contacts', 't.csv');
  ops := jsonb_build_array(
    jsonb_build_object('t', 'c_new', 'ref', 'n1', 'name', '김하나', 'emails', jsonb_build_array('a@x.co'), 'phones', '[]'::jsonb,
      'tags', jsonb_build_array('1회차', '박람회'), 'fields', jsonb_build_object(f_job::text, 'CTO', f_grade::text, 'abc', 'n:참여 동기', '배우고 싶어서'), 'sites', jsonb_build_array(s1)),
    jsonb_build_object('t', 'c_upd', 'id', old, 'emails', '[]'::jsonb, 'phones', '[]'::jsonb,
      'tags', jsonb_build_array('1회차', '기존'), 'fields', jsonb_build_object(f_job::text, 'CEO', 'n:참여 동기', '창업'), 'sites', jsonb_build_array(s1, s2)));
  r := cmd_import_chunk(a, imp, 0, ops);
  assert (r->>'tags_linked')::int = 3, r::text; -- 새 고객 2개 + 기존 고객 1개('기존'은 이미 있어 안 센다)
  assert (r->>'field_values')::int = 4, r::text; -- 새 고객 직책과 참여 동기, 기존 고객 직책과 참여 동기(틀린 숫자 값 'abc'는 건너뜀)
  select id into cid from contacts where name = '김하나';
  assert (select count(*) from contact_tag_links where contact_id = cid) = 2;
  assert (select value from contact_field_values where contact_id = cid and field_id = f_job) = 'CTO';
  assert not exists (select 1 from contact_field_values where contact_id = cid and field_id = f_grade), '틀린 숫자 값은 건너뛴다';
  assert (select count(*) from contact_field_defs where name = '참여 동기' and import_id = imp and kind = 'text') = 1, '새 필드';
  assert (select count(*) from contact_tags where import_id = imp) = 2, '새 태그 둘(1회차, 박람회)';
  assert (select count(*) from contact_sites where contact_id = cid and widget_id = s1) = 1;
  assert (select count(*) from contact_sites where contact_id = old) = 2, '기존 s2 는 그대로, s1 이 더해진다';
  assert (select count(*) from contact_tag_links where contact_id = old) = 2 and exists (select 1 from contact_tag_links where contact_id = old and tag_id = t_old), '기존 태그가 남는다';
  assert (select value from contact_field_values where contact_id = old and field_id = f_job) = 'CEO', '값이 있으면 덮는다';
  -- 두 번째 조각: 같은 새 필드 이름은 새로 만들지 않고 이어 쓴다
  r := cmd_import_chunk(a, imp, 1, jsonb_build_array(jsonb_build_object('t', 'c_new', 'ref', 'n2', 'name', '이둘', 'emails', jsonb_build_array('b@x.co'), 'phones', '[]'::jsonb,
    'tags', jsonb_build_array('1회차'), 'fields', jsonb_build_object('n:참여 동기', '친구 소개'))));
  assert (select count(*) from contact_field_defs where lower(name) = '참여 동기') = 1, '새 필드는 하나';
  perform cmd_import_finish(a, imp, 0);
  assert (select count(*) from events where type = 'contact.tags_changed' and (payload->>'imported')::boolean) = 3;
  assert (select count(*) from events where type = 'contact.fields_changed') = 3;

  -- 되돌리기
  r := cmd_import_undo(a, imp);
  assert not exists (select 1 from contacts where name in ('김하나', '이둘')), '새 고객이 지워진다';
  assert not exists (select 1 from contact_tags where name in ('1회차', '박람회')), '새 태그가 지워진다';
  assert not exists (select 1 from contact_field_defs where name = '참여 동기'), '새 필드가 지워진다';
  assert (select count(*) from contact_tag_links where contact_id = old) = 1 and exists (select 1 from contact_tag_links where contact_id = old and tag_id = t_old), '기존 태그 연결만 남는다';
  assert (select value from contact_field_values where contact_id = old and field_id = f_job) = '개발자', '필드 값이 이전 값으로';
  assert (select array_agg(widget_id) from contact_sites where contact_id = old) = array[s2], '사이트 연결이 돌아온다';
  assert not exists (select 1 from contact_field_values where import_id is not null);

  -- 되돌리기 전에 사람이 고친 값, 다른 곳에서 쓰는 새 태그와 필드는 남긴다
  imp2 := cmd_import_begin(a, w, 'contacts', 't2.csv');
  r := cmd_import_chunk(a, imp2, 0, jsonb_build_array(jsonb_build_object('t', 'c_upd', 'id', old, 'emails', '[]'::jsonb, 'phones', '[]'::jsonb,
    'tags', jsonb_build_array('새태그'), 'fields', jsonb_build_object(f_job::text, 'CFO', 'n:메모필드', 'x'))));
  perform cmd_import_finish(a, imp2, 0);
  perform cmd_contact_fields_set(a, w, old, jsonb_build_object(f_job::text, '사람이 고침'));
  select count(*) into n from contact_field_defs where name = '메모필드';
  assert n = 1;
  insert into contacts (workspace_id, name) values (w, '다른고객') returning id into cid;
  insert into contact_field_values (contact_id, field_id, workspace_id, value) select cid, id, w, 'y' from contact_field_defs where name = '메모필드';
  r := cmd_import_undo(a, imp2);
  assert (select value from contact_field_values where contact_id = old and field_id = f_job) = '사람이 고침', '그 뒤 사람이 고친 값은 그대로';
  assert exists (select 1 from contact_field_defs where name = '메모필드'), '값이 남은 새 필드는 남는다';
  assert not exists (select 1 from contact_tags where name = '새태그'), '쓰는 사람이 없는 새 태그는 지운다';
  raise notice 'OK import tags';
end $$;
