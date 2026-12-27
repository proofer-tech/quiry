-- 대화 열쇠와 사이트(20261228100000) 시험: 다시 올리기, 채우기, 되돌리기, 고른 사이트. 실행: sh scripts/test-import-conv.sh (postgres 17 필요)
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role bypassrls;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid(), plan text default 'free', settings jsonb default '{}', contact_locked_at timestamptz);
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, key text, show_in_app boolean, page_slug text, created_at timestamptz default now(), unique (id, workspace_id));
create table memberships (workspace_id uuid, account_id uuid);
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, memo text, external_id text, merged_into uuid, locked_at timestamptz, last_seen_at timestamptz, created_at timestamptz default now(), deleted_at timestamptz);
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, verified_at timestamptz, unique (workspace_id, kind, value));
create table devices (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, last_active_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid, page_url text, form_id uuid, source text default 'quiry',
  last_message_at timestamptz, last_message_preview text, last_message_sender text, operator_unread_count int default 0, contact_unread_count int default 0,
  contact_last_read_at timestamptz, status text default 'open', created_at timestamptz default now());
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid, conversation_id uuid, sender_type text, sender_contact_id uuid, sender_account_id uuid,
  kind text default 'message', body text, created_at timestamptz default now());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_type text, aggregate_id uuid, payload jsonb, created_at timestamptz default now());
create function preview(t text) returns text language sql as $$ select left(t, 80) $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_type, aggregate_id, payload) values (ws, t, at, aid, p) $$;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
create table no_term (account_id uuid);
create function account_has_permission(a uuid, w uuid, k text) returns boolean language sql as $$ select not (k = 'term.write' and exists (select 1 from no_term where account_id = a)) $$;
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select (settings->>'limit')::bigint from workspaces where id = ws $$;
create function can_use(ws uuid, k text) returns boolean language sql as $$ select false $$;
create table permissions (key text primary key, area text, description text, scope text);
create table permission_groups (id uuid primary key default gen_random_uuid());
create table permission_group_items (group_id uuid, permission_key text, primary key (group_id, permission_key));
create table api_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table oauth_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table forms (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, title text);
create table form_responses (id uuid primary key default gen_random_uuid(), form_id uuid, workspace_id uuid, widget_id uuid, answers jsonb, draft boolean default false, submitted_at timestamptz,
  contact_id uuid, contact_verified boolean, conversation_id uuid);
create table links (id uuid primary key default gen_random_uuid(), workspace_id uuid, skip_screen boolean, deleted_at timestamptz, status text);
create table link_clicks (id text primary key, link_id uuid, workspace_id uuid, utm jsonb, click_ids jsonb, referrer_domain text, device text, os text, browser text, country text, region text, qr boolean, visitor text);
\i supabase/migrations/20261201070000_data_import.sql
\i supabase/migrations/20261204120000_form_responses_import.sql
\i supabase/migrations/20261206020000_contact_tags.sql
\i supabase/migrations/20261206030000_contact_tags_cmd.sql
\i supabase/migrations/20261206040000_import_tags_fields.sql
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
\i supabase/migrations/20261214080000_consent_publish_note.sql
\i supabase/migrations/20261216000000_consent_follow_merge.sql
\i supabase/migrations/20261216010000_consent_publish_backdated.sql
\i supabase/migrations/20261216020000_consent_import.sql
\i supabase/migrations/20261216040001_consent_notices.sql
\i supabase/migrations/20261216060001_send_group.sql
\i supabase/migrations/20261216070000_consent_publish_notify.sql
\i supabase/migrations/20261216080000_consent_text_events.sql
\i supabase/migrations/20261217010000_consent_items_site.sql
\i supabase/migrations/20261217020000_consent_import.sql
create table terms_acceptances (id uuid primary key default gen_random_uuid());
\i supabase/migrations/20261218010000_consent_posted_on.sql
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222040000_credit_deduct_points.sql
\i supabase/migrations/20261222050000_credit_lock.sql
\i supabase/migrations/20261225094000_consent_text_notify.sql
\i supabase/migrations/20261226120000_consent_notice_reason.sql

\i supabase/migrations/20261213110000_contact_draft.sql
\i supabase/migrations/20261223070000_import_mail_off.sql
\i supabase/migrations/20261227000000_import_chunk_alias.sql
\i supabase/migrations/20261228010000_import_consent_ledger.sql
\i supabase/migrations/20261228020000_import_apply.sql
\i supabase/migrations/20261228020000_import_apply.sql

\i supabase/migrations/20261228030000_import_undo.sql
\i supabase/migrations/20261228090000_import_sends.sql

-- 마이그레이션 전: 예전 함수로 가져온 대화
create temp table s (w uuid, a uuid, c1 uuid, c2 uuid, s1 uuid, s2 uuid, old_imp uuid);
create function conv(c uuid, at text, body text, site uuid default null) returns jsonb language sql as $$
  select jsonb_build_object('t', 'conv', 'contact', c, 'status', 'closed', 'widget_id', site,
    'msgs', jsonb_build_array(jsonb_build_object('s', 'contact', 'k', 'message', 'b', body, 'at', at),
      jsonb_build_object('s', 'operator', 'k', 'message', 'b', '답', 'at', '2026-05-01T00:00:00Z'))) $$;
create function run(a uuid, w uuid, ops jsonb, out imp uuid, out r jsonb) language plpgsql as $$
begin
  imp := cmd_import_begin(a, w, 'conversations', 'f.csv');
  r := cmd_import_chunk(a, imp, 0, ops);
  perform cmd_import_finish(a, imp, 0);
end $$;
do $$
declare w uuid; a uuid; c1 uuid; c2 uuid; s1 uuid; s2 uuid; x record;
begin
  insert into accounts default values returning id into a;
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id, key, created_at) values (w, 'main', now() - interval '1 day') returning id into s1;
  insert into widgets (workspace_id, key) values (w, 'two') returning id into s2;
  insert into contacts (workspace_id) values (w) returning id into c1;
  insert into contacts (workspace_id) values (w) returning id into c2;
  select * into x from run(a, w, jsonb_build_array(conv(c1, '2026-04-01T00:00:00Z', '처음')));
  -- 가져오지 않은 대화에는 열쇠가 생기지 않아야 한다
  insert into conversations (workspace_id, contact_id) values (w, c2);
  insert into s values (w, a, c1, c2, s1, s2, x.imp);
end $$;

\i supabase/migrations/20261228100000_import_conv_key.sql
\i supabase/migrations/20261228100000_import_conv_key.sql
\i supabase/migrations/20261228130000_import_conv_preview.sql
\i supabase/migrations/20261228130000_import_conv_preview.sql

do $$
declare v s; x record; y record; n int; m int; ops jsonb;
begin
  select * into v from s;
  assert (select count(*) from conversations where import_key is not null) = 1, '가져온 대화만 채운다';
  assert (select import_key from conversations where import_id = v.old_imp) is not null;
  -- 채운 열쇠로 같은 파일이 걸러진다
  ops := jsonb_build_array(conv(v.c1, '2026-04-01T00:00:00Z', '처음'));
  assert cmd_import_conv_existing(v.w, ops) = 1;
  select count(*) into n from conversations; select count(*) into m from messages;
  select * into x from run(v.a, v.w, ops);
  assert (x.r->>'conversations')::int = 0 and (x.r->>'conversations_existing')::int = 1 and (x.r->>'messages')::int = 0, x.r::text;
  assert (select count(*) from conversations) = n and (select count(*) from messages) = m, '수가 늘지 않는다';
  assert (select (counts->>'conversations_existing')::int from imports where id = x.imp) = 1;

  -- 고객, 시각, 내용 중 하나만 달라도 새 대화. 사이트를 넘기면 그 사이트, 아니면 기본 사이트
  ops := jsonb_build_array(conv(v.c2, '2026-04-01T00:00:00Z', '처음', v.s2), conv(v.c1, '2026-04-01T00:01:00Z', '처음'), conv(v.c1, '2026-04-01T00:00:00Z', '다름'),
    conv(v.c1, '2026-04-01T00:00:00Z', '다름'));
  assert cmd_import_conv_existing(v.w, ops) = 1, '파일 안의 같은 대화';
  assert cmd_import_conv_found(v.w, ops) = '{"conversations": 1, "messages": 2}'::jsonb;
  select * into y from run(v.a, v.w, ops);
  assert (y.r->>'conversations')::int = 3 and (y.r->>'conversations_existing')::int = 1, y.r::text;
  assert (select widget_id from conversations where import_id = y.imp and contact_id = v.c2) = v.s2, '고른 사이트';
  assert (select count(*) from conversations where import_id = y.imp and widget_id = v.s1) = 2, '기본 사이트';
  begin
    perform run(v.a, v.w, jsonb_build_array(conv(v.c1, '2026-04-02T00:00:00Z', '남의 사이트', gen_random_uuid())));
    assert false, '없는 사이트는 거절';
  exception when others then assert sqlerrm = 'site_not_found', sqlerrm;
  end;

  -- 되돌리기: 지워진 대화는 다시 가져오고, 새 메시지가 있어 남은 대화는 열쇠가 비어 새 대화가 된다
  insert into messages (workspace_id, conversation_id, sender_type, body)
    select v.w, id, 'operator', '새 답' from conversations where import_id = y.imp and contact_id = v.c2;
  assert cmd_import_undo_preview(v.a, y.imp) @> '{"remove_conversations": 2, "keep_conversations": 1}'::jsonb, '되돌리기 전 대화 수';
  perform cmd_import_undo(v.a, y.imp);
  assert (select count(*) from conversations where import_id = y.imp) = 1;
  assert (select import_key from conversations where import_id = y.imp) is null, '남은 대화의 열쇠';
  select * into x from run(v.a, v.w, ops);
  assert (x.r->>'conversations')::int = 3 and (x.r->>'conversations_existing')::int = 1, x.r::text;
  raise notice 'ok';
end $$;
