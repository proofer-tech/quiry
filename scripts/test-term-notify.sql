-- 약관 배포 알림(20261216070000) 시험: 알림 선택 저장, 시행일 7일(불리한 변경 30일) 전 오전 10시 계산, 가까우면 거절, 예약 시각 그룹 발송, 안내 기록. 기초 테이블은 뼈대로 만든다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), settings jsonb default '{}', contact_locked_at timestamptz);
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, show_in_app boolean, page_slug text, created_at timestamptz default now());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, merged_into uuid);
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, verified_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid, last_message_at timestamptz, last_message_preview text, last_message_sender text, operator_unread_count int default 0, status text default 'open');
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid, conversation_id uuid, sender_type text, sender_contact_id uuid, body text, created_at timestamptz default now());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_type text, aggregate_id uuid, payload jsonb, created_at timestamptz default now());
create function preview(t text) returns text language sql as $$ select left(t, 80) $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_type, aggregate_id, payload) values (ws, t, at, aid, p) $$;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
create schema if not exists auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table permissions (key text primary key, area text, description text, scope text);
create table permission_groups (id uuid primary key default gen_random_uuid());
create table permission_group_items (group_id uuid, permission_key text, primary key (group_id, permission_key));
create table api_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table oauth_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
\i supabase/migrations/20261214080000_consent_publish_note.sql
\i supabase/migrations/20261216010000_consent_publish_backdated.sql
create table imports (id uuid primary key, workspace_id uuid); create table contact_field_defs (id uuid primary key); -- import_apply_extras 의 행 타입 뼈대
\i supabase/migrations/20261216020000_consent_import.sql
\i supabase/migrations/20261216040001_consent_notices.sql
\i supabase/migrations/20261216060001_send_group.sql
\i supabase/migrations/20261216070000_consent_publish_notify.sql
\i supabase/migrations/20261216080000_consent_text_events.sql

do $$
declare w uuid; a uuid := gen_random_uuid(); i uuid; t1 uuid; t2 uuid; t3 uuid; t4 uuid; r jsonb; today date := (now() at time zone 'Asia/Seoul')::date; bad boolean; c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  g jsonb; s uuid; n jsonb; c3 uuid;
begin
  insert into workspaces default values returning id into w;
  i := (cmd_consent(w, a, 'item_create', '{"name":"광고 수신"}')->>'id')::uuid;
  -- 알리지 않기(기본)는 notify=none 으로 남는다
  t1 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 2, 'body', '가'))->>'id')::uuid;
  r := cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'deploy_note', '다듬음'));
  assert (select notify = 'none' and notify_at is null and not notify_unfavorable from consent_texts where id = t1), 'N1 기본은 알리지 않음';
  assert r->>'notify' = 'none', 'N1b 응답';
  -- 시행일이 7일보다 가까우면 알려요 거절(문구는 초안인 채)
  t2 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 6, 'body', '나'))->>'id')::uuid;
  bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t2, 'deploy_note', 'x', 'notify', 'consenters')); exception when others then bad := sqlerrm like '%notify_too_close%'; end;
  assert bad, 'N2 6일 뒤 시행은 알려요 거절';
  assert (select published_at is null from consent_texts where id = t2), 'N2b 거절되면 배포도 안 됨';
  -- 불리한 변경은 30일
  bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t2, 'effective_on', (today + 20)::text, 'deploy_note', 'x', 'notify', 'consenters', 'unfavorable', true)); exception when others then bad := sqlerrm like '%notify_too_close%'; end;
  assert bad, 'N3 20일 뒤 시행은 불리한 변경이면 거절';
  -- 7일 뒤 시행: 오늘 오전 10시(한국)이거나 이미 지났으면 지금
  r := cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t2, 'effective_on', (today + 7)::text, 'deploy_note', 'x', 'notify', 'consenters'));
  assert (select notify = 'consenters' and not notify_unfavorable and notify_at = greatest(now(), (today::timestamp + interval '10 hours') at time zone 'Asia/Seoul') from consent_texts where id = t2), 'N4 7일 전 오전 10시 또는 지금';
  assert (r->>'notify_at')::timestamptz = (select notify_at from consent_texts where id = t2), 'N4b 응답이 저장값과 같다';
  assert (select payload->>'notify' = 'consenters' from events where type = 'consent.text_published' and aggregate_id = t2), 'N4c 배포 신호에 알림 선택';
  -- 먼 시행일: 정확히 시행일 7일 전 10시, 불리한 변경은 30일 전 10시
  t3 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '다'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t3, 'deploy_note', 'x', 'notify', 'consenters'));
  assert (select notify_at = ((today + 33)::timestamp + interval '10 hours') at time zone 'Asia/Seoul' from consent_texts where id = t3), 'N5 시행일 7일 전 오전 10시';
  t4 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '라'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t4, 'deploy_note', 'x', 'notify', 'consenters', 'unfavorable', true));
  assert (select notify_at = ((today + 10)::timestamp + interval '10 hours') at time zone 'Asia/Seoul' and notify_unfavorable from consent_texts where id = t4), 'N6 불리한 변경은 30일 전 오전 10시';
  bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t4, 'deploy_note', 'x', 'notify', 'all')); exception when others then bad := true; end;
  assert bad, 'N7 모르는 알림 값 거절';

  insert into contacts (id, workspace_id, name) values (c1, w, '가'), (c2, w, '나');
  c3 := gen_random_uuid(); insert into contacts (id, workspace_id, name) values (c3, w, '다');
  -- 예약 그룹 발송: 예약 시각이 그대로 들어가고(이미 지났으면 지금), 같은 배포는 한 그룹
  g := cmd_send_group_add(w, '{"type":"system"}', 'change', t3::text, '변경', jsonb_build_array(
    jsonb_build_object('id', 'NAAAAAAAAAAAAAAA', 'contact_id', c1, 'email', 'a@x.co'), jsonb_build_object('id', 'NBBBBBBBBBBBBBBB', 'contact_id', c2, 'email', 'b@x.co')),
    (select notify_at from consent_texts where id = t3));
  s := (g->>'send_id')::uuid;
  assert (select scheduled_at = (select notify_at from consent_texts where id = t3) and status = 'scheduled' and recipient_count = 2 from sends where id = s), 'S1 예약 시각 그대로';
  assert not (select cmd_send_begin(s)), 'S2 예약 시각 전에는 시작하지 않는다';
  g := cmd_send_group_add(w, '{"type":"system"}', 'change', t3::text, '변경', jsonb_build_array(jsonb_build_object('id', 'NCCCCCCCCCCCCCCC', 'contact_id', c3, 'email', 'c@x.co')), now() + interval '1 day');
  assert (g->>'send_id')::uuid = s and not (g->>'created')::boolean and (select scheduled_at = (select notify_at from consent_texts where id = t3) from sends where id = s), 'S3 같은 배포는 한 그룹, 기존 예약 유지';
  -- 과거 예약은 지금으로
  g := cmd_send_group_add(w, '{"type":"system"}', 'change', t2::text, '변경', jsonb_build_array(jsonb_build_object('id', 'NDDDDDDDDDDDDDDD', 'contact_id', c1, 'email', 'a@x.co')), now() - interval '3 hours');
  assert (select scheduled_at >= now() - interval '1 minute' from sends where id = (g->>'send_id')::uuid), 'S4 지난 시각은 지금';

  -- 안내 기록: 받는 사람 전체가 한 번에 남고, 두 번 불러도 중복이 없다
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c1, 'item_id', i)); perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c2, 'item_id', i));
  n := cmd_consent_notice_change(w, '{"type":"system"}', s, t3::text, i);
  assert (n->>'recorded')::int = 3 or (n->>'recorded')::int = 2, 'R1 기록 수 ' || n::text;
  assert (select count(*) from consent_notices where kind = 'change' and cycle_key = t3::text and item_id = i) = (n->>'recorded')::int, 'R2 기록 행 수';
  assert (select count(*) from consent_notices where recipient_id in ('NAAAAAAAAAAAAAAA', 'NBBBBBBBBBBBBBBB') and status = 'queued') = 2, 'R3 받는 사람과 결과 연결';
  n := cmd_consent_notice_change(w, '{"type":"system"}', s, t3::text, i);
  assert (n->>'recorded')::int = 0, 'R4 두 번째는 기록 0';
  assert (select count(*) from events where type = 'consent.notice_recorded' and aggregate_id = s) = 2, 'R5 쓰기마다 신호';
  perform cmd_send_mark('NAAAAAAAAAAAAAAA', 'sent', 'p1', null);
  assert (select status = 'sent' from consent_notices where recipient_id = 'NAAAAAAAAAAAAAAA'), 'R6 발송 결과가 기록에 따라온다';
  -- 약관 초안 만들기와 고치기도 신호를 한 건씩 남기고, 본문과 배포 메모는 싣지 않는다
  t4 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 50, 'body', '비밀본문', 'deploy_note', '비밀메모'))->>'id')::uuid;
  assert (select count(*) from events where type = 'consent.text_created' and aggregate_id = t4) = 1, 'E1 초안 만들기 신호 한 건';
  perform cmd_consent(w, a, 'text_update', jsonb_build_object('text_id', t4, 'body', '고친본문'));
  assert (select count(*) from events where type = 'consent.text_updated' and aggregate_id = t4) = 1, 'E2 고치기 신호 한 건';
  assert (select count(*) from events where aggregate_id = t4 and (payload::text like '%본문%' or payload::text like '%메모%')) = 0, 'E3 본문과 메모는 싣지 않음';
  assert (select payload->>'seq' = '1' and payload->>'item_id' = i::text and payload->>'effective_on' = (today + 50)::text from events where type = 'consent.text_created' and aggregate_id = t4), 'E4 payload 필드';
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t4, 'deploy_note', 'm'));
  assert (select count(*) from events where type = 'consent.text_published' and aggregate_id = t4) = 1, 'E5 배포 신호는 그대로 한 건';
  raise notice 'ok term notify';
end $$;
