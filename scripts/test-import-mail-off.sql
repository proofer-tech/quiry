-- 고객 가져오기의 발송 메일 안 받음(20261223070000) 시험: 안 받음 줄이 send_mail_off_at 을 채우고, 끈 고객은 다시 켜지지 않으며, 되돌리기가 가져오기 전 값으로 돌린다.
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
  last_seen_at timestamptz, created_at timestamptz default now(), send_mail_off_at timestamptz, send_mail_off_via text);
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

\i supabase/migrations/20261223070000_import_mail_off.sql

do $$
declare
  w uuid; a uuid; imp uuid; imp2 uuid; ca uuid; cb uuid; cc uuid; t0 timestamptz := now() - interval '30 days'; t1 timestamptz := now() - interval '3 days'; r jsonb;
begin
  insert into accounts default values returning id into a;
  insert into workspaces default values returning id into w;
  insert into contacts (workspace_id, name) values (w, 'A') returning id into ca;
  insert into contacts (workspace_id, name, send_mail_off_at, send_mail_off_via) values (w, 'B', t0, 'link') returning id into cb;
  insert into imports (workspace_id, account_id, kind, file_name, via, status) values (w, a, 'contacts', 't.csv', 'console', 'running') returning id into imp;

  -- 1) 안 받음 줄: 시각이 있으면 그 값, 없으면 반영 시각. 이미 끈 고객(B)은 시각도 안 바뀐다
  r := cmd_import_chunk(a, imp, 0, jsonb_build_array(
    jsonb_build_object('t', 'c_upd', 'id', ca, 'emails', '[]'::jsonb, 'phones', '[]'::jsonb, 'mail_off', jsonb_build_object('at', t1)),
    jsonb_build_object('t', 'c_upd', 'id', cb, 'emails', '[]'::jsonb, 'phones', '[]'::jsonb, 'mail_off', jsonb_build_object('at', t1)),
    jsonb_build_object('t', 'c_new', 'ref', 'n1', 'name', 'C', 'emails', jsonb_build_array('c@x.co'), 'phones', '[]'::jsonb, 'mail_off', jsonb_build_object('at', null))));
  select id into cc from contacts where workspace_id = w and name = 'C';
  assert (select send_mail_off_at from contacts where id = ca) = t1, '메일 끈 시각 값을 쓴다';
  assert (select send_mail_off_at from contacts where id = cb) = t0, '이미 끈 고객은 그대로';
  assert (select send_mail_off_at from contacts where id = cc) <= now() and (select send_mail_off_at from contacts where id = cc) > now() - interval '1 minute', '시각이 없으면 반영 시각';
  assert (r->>'mail_off')::int = 2, '새로 끈 사람은 A 와 C 둘: %', r;

  -- 2) 받음이나 빈 칸 줄(mail_off 키 없음)은 지금 값을 둔다: 끈 고객이 다시 켜지지 않는다
  perform cmd_import_chunk(a, imp, 1, jsonb_build_array(jsonb_build_object('t', 'c_upd', 'id', cb, 'name', 'B2', 'emails', '[]'::jsonb, 'phones', '[]'::jsonb)));
  assert (select send_mail_off_at from contacts where id = cb) = t0, '받음 줄로 다시 켜지지 않는다';

  -- 3) 되돌리기: A 는 가져오기 전 값(null)으로, B 는 그대로, 새 고객 C 는 지워진다
  perform cmd_import_undo(a, imp);
  assert (select send_mail_off_at from contacts where id = ca) is null, 'A 가 가져오기 전 값으로';
  assert (select send_mail_off_at from contacts where id = cb) = t0, 'B 는 가져오기가 끈 게 아니라 그대로';
  assert not exists (select 1 from contacts where id = cc), '새 고객은 지워진다';

  -- 4) 가져온 뒤 사람이 직접 다시 켠 고객은 되돌리기가 건드리지 않는다
  insert into imports (workspace_id, account_id, kind, file_name, via, status) values (w, a, 'contacts', 't2.csv', 'console', 'running') returning id into imp2;
  perform cmd_import_chunk(a, imp2, 0, jsonb_build_array(jsonb_build_object('t', 'c_upd', 'id', ca, 'emails', '[]'::jsonb, 'phones', '[]'::jsonb, 'mail_off', jsonb_build_object('at', t1))));
  update contacts set send_mail_off_at = null where id = ca;
  update contacts set send_mail_off_at = t0 where id = ca;
  perform cmd_import_undo(a, imp2);
  assert (select send_mail_off_at from contacts where id = ca) = t0, '그 뒤 바뀐 값은 두고 지나간다';
  raise notice 'ok import mail off';
end $$;
