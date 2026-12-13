-- Free 연락처 1,000명 초과 시 워크스페이스 잠금(20261213020000) 시험: 잠김, 풀림, 이벤트, 예약 센드 정지, 연락처 새로 받기. 기초 테이블은 뼈대로 만든다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), settings jsonb default '{}');
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, show_in_app boolean, page_slug text, created_at timestamptz default now());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, source text, source_id text, name text, external_id text, merged_into uuid, created_at timestamptz default now());
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, verified_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid, last_message_at timestamptz, last_message_preview text, last_message_sender text, operator_unread_count int default 0, status text default 'open');
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid, conversation_id uuid, sender_type text, sender_contact_id uuid, body text, created_at timestamptz default now());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid, payload jsonb);
create function preview(t text) returns text language sql as $$ select left(t, 80) $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_id, payload) values (ws, t, aid, p) $$;
create table permissions (key text primary key, area text, description text, scope text);
create table permission_groups (id uuid primary key default gen_random_uuid());
create table permission_group_items (group_id uuid, permission_key text, primary key (group_id, permission_key));
create table api_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table oauth_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
\i supabase/migrations/20261201000000_workspace_plan.sql
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261213000000_send_deliveries.sql
\i supabase/migrations/20261201040000_contact_lock.sql
\i supabase/migrations/20261201050001_contact_events.sql
\i supabase/migrations/20261213020000_contact_over_limit.sql
\i supabase/migrations/20261213110000_contact_draft.sql
\i supabase/migrations/20261213120000_contact_limit_no_draft.sql
-- 운영에서 contacts 의 트리거는 20261201000000 이 만든다. 뼈대에는 없어 같은 이름으로 건다.
create trigger contacts_plan_limit_trg before insert on contacts for each row execute function contacts_plan_limit();

do $$
declare f uuid; p uuid; d uuid; s uuid; a jsonb := '{"type":"system"}'; ok boolean;
begin
  insert into workspaces (settings, plan) values ('{"services":{"send":true}}', 'free') returning id into f;
  insert into workspaces (plan) values ('partner') returning id into p;
  insert into widgets (workspace_id) values (f);
  insert into contacts (workspace_id, source, source_id, name) select f, 'quiry', 'c' || g, 'n' from generate_series(1, 1000) g;
  assert (select contact_locked_at from workspaces where id = f) is null, '1000명까지는 안 잠김';
  -- 예약 센드를 하나 걸어 둔다
  s := cmd_send_create(f, a, '안내', '[]');
  perform cmd_send_schedule(f, a, s, now() - interval '1 minute', jsonb_build_array(jsonb_build_object('id', 'AAAAAAAAAAAAAAAA', 'email', 'a@x.co')), '{}');
  -- 1001번째 연락처는 거절되지 않고 받아지며 워크스페이스가 잠긴다. 연락처 자체는 잠기지 않는다
  insert into contacts (workspace_id, source, source_id, name) values (f, 'quiry', 'c1001', 'n');
  assert (select count(*) from contacts where workspace_id = f) = 1001, '1001번째도 저장된다';
  assert (select contact_locked_at from workspaces where id = f) is not null, '1001명이면 워크스페이스 잠김';
  assert (select count(*) from contacts where workspace_id = f and locked_at is not null) = 0, '연락처별 잠금은 없다';
  assert (select count(*) from events where workspace_id = f and type = 'workspace.contact_locked') = 1, '잠김 이벤트 한 줄';
  insert into contacts (workspace_id, source, source_id, name) values (f, 'quiry', 'c1002', 'n');
  assert (select count(*) from events where workspace_id = f and type = 'workspace.contact_locked') = 1, '이미 잠겼으면 이벤트 없음';
  -- 예약 센드는 잠긴 동안 시작하지 않는다
  assert not cmd_send_begin(s), '잠기면 발송 시작 안 함';
  assert (select status from sends where id = s) = 'scheduled', '센드는 예약 상태로 남는다';
  -- 지우기는 되고, 1000명 이하가 되면 풀린다
  delete from contacts where workspace_id = f and source_id = 'c1';
  assert (select contact_locked_at from workspaces where id = f) is not null, '1001명이면 그대로';
  delete from contacts where workspace_id = f and source_id = 'c2';
  assert (select contact_locked_at from workspaces where id = f) is null, '1000명이 되면 풀림';
  assert (select count(*) from events where workspace_id = f and type = 'workspace.contact_unlocked') = 1, '풀림 이벤트 한 줄';
  assert cmd_send_begin(s), '풀리면 발송 재개';
  -- 병합으로 줄어도 풀리고, 다시 늘면 잠긴다
  insert into contacts (workspace_id, source, source_id, name) values (f, 'quiry', 'd1', 'n'), (f, 'quiry', 'd2', 'n');
  assert (select contact_locked_at from workspaces where id = f) is not null, '다시 잠김';
  update contacts set merged_into = (select id from contacts where workspace_id = f and source_id = 'c3') where workspace_id = f and source_id = 'c4';
  update contacts set merged_into = (select id from contacts where workspace_id = f and source_id = 'c3') where workspace_id = f and source_id = 'c5';
  assert (select contact_locked_at from workspaces where id = f) is null, '병합으로 줄면 풀림';
  -- partner 는 안 잠기고, plan 이 바뀌면 따라간다
  insert into contacts (workspace_id, source, source_id, name) select p, 'quiry', 'p' || g, 'n' from generate_series(1, 1001) g;
  assert (select contact_locked_at from workspaces where id = p) is null, 'partner 는 안 잠김';
  update workspaces set plan = 'free' where id = p;
  assert (select contact_locked_at from workspaces where id = p) is not null, 'free 로 바뀌면 잠김';
  update workspaces set plan = 'partner' where id = p;
  assert (select contact_locked_at from workspaces where id = p) is null, 'partner 로 바뀌면 풀림';
  -- 이전: 고객별 잠금이 남은 것을 푼다
  update contacts set locked_at = now() where workspace_id = f and source_id = 'd1';
  update contacts set locked_at = null where locked_at is not null;
  assert (select count(*) from contacts where locked_at is not null) = 0, '고객별 잠금 해제';
  -- 임시 고객은 세지 않는다: 일반 1,000명 + 임시 500명이어도 안 잠기고, 임시가 일반이 되어 1,001번째가 되면 잠긴다
  insert into workspaces (plan) values ('free') returning id into d;
  insert into contacts (workspace_id, source, source_id, name) select d, 'quiry', 'g' || g, 'n' from generate_series(1, 1000) g;
  insert into contacts (workspace_id, source, source_id) select d, 'quiry', 'x' || g from generate_series(1, 500) g;
  assert (select count(*) from contacts where workspace_id = d and draft) = 500, '이름 없는 고객은 임시';
  assert (select contact_locked_at from workspaces where id = d) is null, '임시 500명이 있어도 안 잠김';
  update contacts set name = 'n' where workspace_id = d and source_id = 'x1';
  assert (select contact_locked_at from workspaces where id = d) is not null, '임시가 일반이 되어 1001번째면 잠김(이름)';
  update contacts set name = null where workspace_id = d and source_id = 'x1';
  assert (select contact_locked_at from workspaces where id = d) is null, '다시 임시가 되면 풀림';
  insert into contact_identities (workspace_id, contact_id, kind, value) select d, id, 'email', 'a@b.c' from contacts where workspace_id = d and source_id = 'x2';
  assert (select contact_locked_at from workspaces where id = d) is not null, '이메일을 얻어 일반이 되면 잠김(식별 필드)';
  delete from workspaces where id = d;
  delete from workspaces where id in (f, p);
  raise notice 'ok';
end $$;
