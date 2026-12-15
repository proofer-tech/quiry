-- term 권한 마이그레이션 시험: send.read, send.write 를 가진 그룹과 토큰만 같은 값으로 term 키를 받고, send 가 없으면 받지 않으며, RLS 가 term 키를 쓴다.
\set ON_ERROR_STOP on
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
create table consent_items (id uuid primary key, workspace_id uuid);
create table consent_texts (id uuid primary key, workspace_id uuid);
create table consent_events (id uuid primary key, workspace_id uuid);
create table consents (id uuid primary key, workspace_id uuid);
create policy ws_read on consent_items for select to authenticated using (account_has_site_permission(auth.uid(), workspace_id, null, array['send.read', 'send.write']));
create table permissions (key text primary key, area text not null, description text not null, scope text not null default 'workspace');
create table permission_groups (id uuid primary key default gen_random_uuid(), name text);
create table permission_group_items (group_id uuid, permission_key text, primary key (group_id, permission_key));
create table api_tokens (id uuid primary key default gen_random_uuid(), name text, permission_keys text[]);
create table oauth_tokens (id uuid primary key default gen_random_uuid(), name text, permission_keys text[]);
insert into permissions values ('send.read', 'send', 'x', 'workspace'), ('send.write', 'send', 'x', 'workspace'), ('contact.read', 'contact', 'x', 'workspace');
insert into permission_groups (id, name) values ('00000000-0000-0000-0000-000000000001', 'both'), ('00000000-0000-0000-0000-000000000002', 'readonly'), ('00000000-0000-0000-0000-000000000003', 'nosend');
insert into permission_group_items values
  ('00000000-0000-0000-0000-000000000001', 'send.read'), ('00000000-0000-0000-0000-000000000001', 'send.write'),
  ('00000000-0000-0000-0000-000000000002', 'send.read'), ('00000000-0000-0000-0000-000000000003', 'contact.read');
insert into api_tokens (name, permission_keys) values ('both', array['send.read', 'send.write']), ('nosend', array['contact.read', 'contact.edit']), ('readonly', array['send.read']);
insert into oauth_tokens (name, permission_keys) values ('all', null);
\i supabase/migrations/20261216020000_term_permissions.sql
\i supabase/migrations/20261216020000_term_permissions.sql
do $$ begin
  assert (select count(*) from permissions where key like 'term.%') = 2, 'two keys';
  assert (select array_agg(permission_key order by permission_key) from permission_group_items where group_id = '00000000-0000-0000-0000-000000000001') = array['send.read', 'send.write', 'term.read', 'term.write'], 'both group';
  assert (select array_agg(permission_key order by permission_key) from permission_group_items where group_id = '00000000-0000-0000-0000-000000000002') = array['send.read', 'term.read'], 'readonly group gets read only';
  assert (select array_agg(permission_key) from permission_group_items where group_id = '00000000-0000-0000-0000-000000000003') = array['contact.read'], 'no send, no term';
  assert (select permission_keys from api_tokens where name = 'nosend') = array['contact.read', 'contact.edit'], 'nosend token untouched';
  assert (select count(*) from api_tokens where name = 'both' and permission_keys @> array['term.read', 'term.write'] and cardinality(permission_keys) = 4) = 1, 'both token';
  assert (select count(*) from api_tokens where name = 'readonly' and permission_keys @> array['term.read'] and not permission_keys @> array['term.write']) = 1, 'readonly token';
  assert (select permission_keys from oauth_tokens) is null, 'null stays null';
  assert (select count(*) from pg_policies where tablename in ('consent_items', 'consent_texts', 'consent_events', 'consents') and qual like '%term.read%' and qual not like '%send.%') = 4, 'rls uses term';
  raise notice 'term-perms sql ok';
end $$;
