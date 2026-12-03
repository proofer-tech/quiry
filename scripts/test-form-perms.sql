-- 설문 권한 마이그레이션 시험: 전체 권한 그룹과 토큰에만 새 키가 들어가고, 일부 권한 그룹은 그대로이며, RLS 정책이 새 키를 쓰는지 본다.
\set ON_ERROR_STOP on
do $$ begin create role authenticated; exception when duplicate_object then null; end $$; do $$ begin create role anon; exception when duplicate_object then null; end $$; do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid);
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, last_seen_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid);
create table accounts (id uuid primary key default gen_random_uuid());
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
create table permissions (key text primary key, area text not null, description text not null, scope text not null default 'workspace');
create table permission_groups (id uuid primary key default gen_random_uuid(), name text);
create table permission_group_items (group_id uuid, permission_key text, primary key (group_id, permission_key));
create table api_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table oauth_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
insert into permissions (key, area, description) select 'k' || g, 'x', 'x' from generate_series(1, 28) g;
\i supabase/migrations/20261204010000_forms.sql
-- 전체 28개를 가진 그룹, 하나 빠진 그룹, 빈 그룹
insert into permission_groups (id, name) values ('00000000-0000-0000-0000-000000000001', 'all'), ('00000000-0000-0000-0000-000000000002', 'part'), ('00000000-0000-0000-0000-000000000003', 'none');
insert into permission_group_items select '00000000-0000-0000-0000-000000000001', key from permissions;
insert into permission_group_items select '00000000-0000-0000-0000-000000000002', key from permissions where key <> 'k1';
insert into api_tokens (permission_keys) select array_agg(key) from permissions;
insert into api_tokens (permission_keys) select array_agg(key) from permissions where key <> 'k1';
insert into oauth_tokens (permission_keys) values (null);
\i supabase/migrations/20261204050000_form_permissions.sql
\i supabase/migrations/20261204050000_form_permissions.sql
do $$ begin
  assert (select count(*) from permissions) = 32, 'permission count';
  assert (select count(*) from permission_group_items where group_id = '00000000-0000-0000-0000-000000000001') = 32, 'all group gets 4';
  assert (select count(*) from permission_group_items where group_id = '00000000-0000-0000-0000-000000000002') = 27, 'part group untouched';
  assert (select count(*) from permission_group_items where group_id = '00000000-0000-0000-0000-000000000003') = 0, 'empty group untouched';
  assert (select count(*) from api_tokens where cardinality(permission_keys) = 32) = 1, 'full token gets 4';
  assert (select count(*) from api_tokens where cardinality(permission_keys) = 27) = 1, 'partial token untouched';
  assert (select permission_keys from oauth_tokens) is null, 'null stays null';
  assert (select count(*) from pg_policies where tablename = 'form_responses' and qual like '%form.response.read%') = 1, 'responses policy';
  assert (select count(*) from pg_policies where tablename in ('forms', 'form_questions') and qual like '%form.read%') = 2, 'forms policies';
  assert (select count(*) from pg_policies where tablename like 'form%' and qual like '%conversation.%') = 0, 'no conversation keys left';
  raise notice 'form-perms sql ok';
end $$;
