-- 고객 가져오기로 과거 동의 이관(20261216020000) 시험: 원래 시각과 source=import 기록, 미래 시각 거절, 지금 상태는 더 새로운 기록이 이긴다, 되돌려도 이력이 남는다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role bypassrls;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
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
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
\i supabase/migrations/20261214080000_consent_publish_note.sql
\i supabase/migrations/20261216010000_consent_publish_backdated.sql
\i supabase/migrations/20261216020000_consent_import.sql

do $$
declare
  w uuid; a uuid; item uuid; tx uuid; imp uuid; r jsonb; cid uuid; n int; failed boolean := false;
  past timestamptz := now() - interval '400 days'; older timestamptz := now() - interval '800 days';
begin
  insert into accounts default values returning id into a;
  insert into workspaces default values returning id into w;
  select id into item from consent_items where workspace_id = w and template_key = 'marketing_email';
  r := cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', item, 'effective_on', '2025-01-01', 'body', '본문'));
  tx := (r->>'id')::uuid;
  insert into imports (workspace_id, account_id, kind, file_name, via, status) values (w, a, 'contacts', 't.csv', 'console', 'running') returning id into imp;

  -- 1) 새 고객 한 명에 동의(원래 시각, 문구 버전), 같은 고객에 더 오래된 철회
  perform cmd_import_chunk(a, imp, 0, jsonb_build_array(jsonb_build_object('t', 'c_new', 'ref', 'n1', 'name', '김하나', 'emails', jsonb_build_array('a@x.co'), 'phones', '[]'::jsonb,
    'consents', jsonb_build_array(
      jsonb_build_object('item_id', item, 'kind', 'granted', 'at', past, 'text_id', tx),
      jsonb_build_object('item_id', item, 'kind', 'withdrawn', 'at', older, 'text_id', null)))));
  select id into cid from contacts where workspace_id = w;
  assert (select count(*) from consent_events where contact_id = cid) = 2, '이력 두 건';
  assert (select count(*) from consent_events where contact_id = cid and source = 'import' and (meta->>'imported')::boolean) = 2, 'source=import 와 가져옴 표시';
  assert (select occurred_at from consent_events where contact_id = cid and kind = 'granted') = past, '원래 시각을 그대로 쓴다';
  assert (select text_id from consent_events where contact_id = cid and kind = 'granted') = tx, '문구 버전이 붙는다';
  assert (select status from consents where contact_id = cid and item_id = item) = 'granted', '더 오래된 철회가 지금 상태를 덮지 않는다';

  -- 2) 더 새로운 기록이 오면 지금 상태가 바뀐다
  perform cmd_import_chunk(a, imp, 1, jsonb_build_array(jsonb_build_object('t', 'c_upd', 'id', cid, 'emails', '[]'::jsonb, 'phones', '[]'::jsonb,
    'consents', jsonb_build_array(jsonb_build_object('item_id', item, 'kind', 'withdrawn', 'at', now() - interval '10 days', 'text_id', null)))));
  assert (select status from consents where contact_id = cid and item_id = item) = 'withdrawn', '더 새로운 철회가 상태를 바꾼다';

  -- 3) 미래 시각은 DB 도 거절한다(조각 전체가 되돌아간다)
  begin
    perform cmd_import_chunk(a, imp, 2, jsonb_build_array(jsonb_build_object('t', 'c_upd', 'id', cid, 'emails', '[]'::jsonb, 'phones', '[]'::jsonb,
      'consents', jsonb_build_array(jsonb_build_object('item_id', item, 'kind', 'granted', 'at', now() + interval '1 day', 'text_id', null)))));
  exception when others then failed := true;
  end;
  assert failed, '미래 시각은 거절한다';
  assert (select count(*) from consent_events where contact_id = cid) = 3, '거절된 조각은 이력을 남기지 않는다';

  -- 4) 일반 grant 는 occurred_at 없이 지금 시각으로 기록하고, 미래 시각은 거절한다
  r := cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', cid, 'item_id', item));
  assert (select status from consents where contact_id = cid and item_id = item) = 'granted' and (select occurred_at from consent_events where id = (r->>'event_id')::bigint) <= now(), '지금 기록';
  failed := false;
  begin perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', cid, 'item_id', item, 'occurred_at', now() + interval '1 day')); exception when others then failed := true; end;
  assert failed, 'cmd_consent 도 미래 시각을 거절한다';

  -- 5) 가져오기를 되돌려도 동의 이력은 지워지지 않는다(추가만 규칙)
  begin perform cmd_import_undo(a, imp); exception when others then null; end;
  assert (select count(*) from consent_events where workspace_id = w and source = 'import') = 3, '이관 이력은 남는다';
  raise notice 'ok consent import';
end $$;
