-- SES 공유 카운터와 Throttling 되돌림 시험(20261216050000). 실행: sh scripts/test-send-rate.sh
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), settings jsonb default '{}');
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, show_in_app boolean, page_slug text, created_at timestamptz default now());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, merged_into uuid);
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
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261213000000_send_deliveries.sql
\i supabase/migrations/20261214010000_send_provider.sql
\i supabase/migrations/20261214100000_send_suspend.sql
\i supabase/migrations/20261216050000_send_rate.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare w uuid; s uuid; i int; n int; st text; rid text := repeat('a', 16);
begin
  select count(*) into n from (select ses_rate_take(14, 60000) r from generate_series(1,20)) x where r = 0;
  perform pass(n = 14, '20번 요청 중 한도 14 만 통과');
  perform pass((select ses_rate_take(14, 60000)) > 0, '넘치면 기다릴 시간(ms)을 돌려준다');
  insert into workspaces default values returning id into w;
  insert into sends (workspace_id, status) values (w, 'sending') returning id into s;
  insert into send_recipients (id, send_id, workspace_id, email, status) values (rid, s, w, 'a@b.co', 'sending');
  st := cmd_send_requeue(rid, 'Maximum sending rate exceeded', 4, 2);
  perform pass(st = 'queued' and (select status = 'queued' and attempts = 1 and retry_at > now() + interval '2 seconds' from send_recipients where id = rid), 'Throttling 은 queued 로 돌아가고 다음 시각이 뒤로 밀린다');
  update send_recipients set status = 'sending' where id = rid;
  st := cmd_send_requeue(rid, 'Maximum sending rate exceeded', 4, 2);
  update send_recipients set status = 'sending' where id = rid;
  st := cmd_send_requeue(rid, 'Maximum sending rate exceeded', 4, 2);
  perform pass(st = 'failed' and (select status = 'failed' and error like 'throttled_giveup%' and retry_at is null from send_recipients where id = rid), '상한을 넘으면 failed 로 끝나고 사유가 남는다');
end $$;
