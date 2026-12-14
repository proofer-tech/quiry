-- 위반 정지 시험(20261214100000): 신고 3건, 200통 비율, 해제, 90일 2회 검토 표시, 상태 구분. 실행: sh scripts/test-send-suspend.sh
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

create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
create function st(w uuid) returns text language sql as $$ select cmd_send_status(w)->>'state' $$;

do $$
declare w uuid; a jsonb := '{"type":"operator"}'; s uuid; i int; n int;
begin
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id) values (w);
  s := cmd_send_create(w, a, 'x', '[]');
  -- 신고 2건: 경고, 정지 아님
  for i in 1..2 loop
    insert into send_recipients (id, send_id, workspace_id, email, status, sent_at, provider_id) values ('R' || repeat('a', 14) || i, s, w, 'a' || i || '@x.co', 'sent', now(), 'p' || i);
    perform cmd_send_track('p' || i, 'complained', now());
  end loop;
  perform pass(st(w) = 'warning' and not (select send_paused from workspaces where id = w), '신고 2건은 경고만');
  -- 3건째: 정지와 사유
  insert into send_recipients (id, send_id, workspace_id, email, status, sent_at, provider_id) values ('R' || repeat('a', 14) || 3, s, w, 'a3@x.co', 'sent', now(), 'p3');
  perform cmd_send_track('p3', 'complained', now());
  perform pass(st(w) = 'violation' and (select send_paused and send_pause_reason = 'violation' from workspaces where id = w), '신고 3건이면 정지');
  perform pass((cmd_send_status(w)->>'reason') = 'complaints' and (cmd_send_status(w)->>'blocked')::boolean, '사유가 상태에 담긴다');
  perform pass((select count(*) from send_suspensions where workspace_id = w) = 1, '같은 정지를 두 번 만들지 않는다');
  -- 해제
  perform pass(cmd_send_violation_release(w, a), '운영자 해제');
  perform pass(not (select send_paused from workspaces where id = w) and st(w) <> 'violation', '해제로 정지가 풀린다');
  perform pass(not cmd_send_violation_release(w, a), '정지가 없으면 해제는 false');
  -- 해제 뒤에는 해제 전 신고로 곧바로 다시 정지하지 않는다
  perform pass(not cmd_send_violation_check(w), '해제 전 신고만으로는 재정지 없음');
  -- 신고가 30일 밖이면 세지 않는다(오래된 것으로 바꿔 재판정)
  update send_recipients set complained_at = now() - interval '31 days' where workspace_id = w;
  perform pass(st(w) = 'ok', '30일 지난 신고는 세지 않는다');
  -- 비율: 199통에서 신고 2건(1%)은 비율 기준 미적용, 200통부터 적용
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id) values (w);
  s := cmd_send_create(w, a, 'y', '[]');
  insert into send_deliveries (workspace_id, channel, to_addr, status, sent_at) select w, 'mail', 'q' || g, 'sent', now() from generate_series(1, 199) g;
  insert into send_deliveries (workspace_id, channel, to_addr, status, sent_at, provider_id, complained_at) values (w, 'mail', 'c1', 'sent', now() - interval '1 hour', 'c1', now() - interval '1 hour'), (w, 'mail', 'c2', 'sent', now(), 'c2', null);
  -- 현재 200통에 신고 1건(0.5%)
  perform pass(st(w) = 'ok' or st(w) = 'warning', '신고 1건은 정지 아님');
  perform cmd_send_track('c2', 'complained', now());
  perform pass(st(w) = 'violation' and (cmd_send_status(w)->>'reason') = 'rate', '200통 이상에서 0.3% 넘으면 정지(비율)');
  -- 199통이면 비율 미적용
  perform cmd_send_violation_release(w, a);
  delete from send_deliveries where workspace_id = w and to_addr = 'q1';
  perform pass(not cmd_send_violation_check(w), '199통 이하는 비율 기준을 적용하지 않는다');
  -- 90일 안 2회 정지: 검토 표시
  perform pass(not (cmd_send_status(w)->>'review')::boolean, '1회 정지만으로는 검토 표시 없음');
  insert into send_deliveries (workspace_id, channel, to_addr, status, sent_at) values (w, 'mail', 'q1', 'sent', now());
  update send_deliveries set complained_at = now() + interval '1 second' where workspace_id = w and to_addr = 'q1';
  perform pass(cmd_send_violation_check(w), '다시 정지');
  perform pass((cmd_send_status(w)->>'review')::boolean, '90일 안 2회 정지에는 검토 표시');
  -- 상태 구분: ses, domain, 한도
  insert into workspaces default values returning id into w;
  update workspaces set send_paused = true, send_pause_reason = 'account_suspended' where id = w;
  perform pass(st(w) = 'ses', 'SES 정지');
  update workspaces set send_pause_reason = 'domain_unverified' where id = w;
  perform pass(st(w) = 'domain', '도메인 인증 풀림');
  update workspaces set send_paused = false, send_pause_reason = null, send_month_limit = 10 where id = w;
  insert into send_deliveries (workspace_id, channel, to_addr, status, sent_at) select w, 'mail', 'm' || g, 'sent', now() from generate_series(1, 8) g;
  perform pass(st(w) = 'limit_80' and not (cmd_send_status(w)->>'blocked')::boolean, '한도 80%');
  insert into send_deliveries (workspace_id, channel, to_addr, status, sent_at) select w, 'mail', 'n' || g, 'sent', now() from generate_series(1, 2) g;
  perform pass(st(w) = 'limit_100' and (cmd_send_status(w)->>'blocked')::boolean, '한도 100%는 막는다');
end $$;
