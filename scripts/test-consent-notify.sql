-- 게시한 판에 고지 붙이기(20261225094000) 시험: notice_message 저장, text_notify 성공과 거절, 날짜 규칙, 이벤트. 기초 테이블은 뼈대로 만든다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), settings jsonb default '{}', contact_locked_at timestamptz);
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, key text, show_in_app boolean, page_slug text, created_at timestamptz default now());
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
create table imports (id uuid primary key, workspace_id uuid); create table contact_field_defs (id uuid primary key);
\i supabase/migrations/20261216020000_consent_import.sql
\i supabase/migrations/20261216040001_consent_notices.sql
\i supabase/migrations/20261216060001_send_group.sql
\i supabase/migrations/20261216070000_consent_publish_notify.sql
\i supabase/migrations/20261216080000_consent_text_events.sql
\i supabase/migrations/20261217010000_consent_items_site.sql
\i supabase/migrations/20261217020000_consent_import.sql
create table terms_acceptances (id uuid primary key default gen_random_uuid());
\i supabase/migrations/20261218010000_consent_posted_on.sql
\i supabase/migrations/20261225094000_consent_text_notify.sql
\i supabase/migrations/20261226120000_consent_notice_reason.sql
\i supabase/migrations/20261228150000_send_cancel_notice.sql

do $$
declare w uuid; a uuid := gen_random_uuid(); s uuid; i uuid; t1 uuid; t2 uuid; t3 uuid; t4 uuid; t5 uuid; r jsonb; today date := (now() at time zone 'Asia/Seoul')::date; bad boolean; h text; rule10 timestamptz; c uuid; g uuid; at0 timestamptz;
begin
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id, key) values (w, 'x') returning id into s;
  i := (cmd_consent(w, a, 'item_create', jsonb_build_object('name', '광고', 'site_id', s))->>'id')::uuid;
  -- 게시 때 안내문 저장, 3000자 초과 거절
  t1 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '가'))->>'id')::uuid;
  bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'deploy_note', 'x', 'notice_message', repeat('가', 3001))); exception when others then bad := sqlerrm like '%notice_message_too_long%'; end;
  assert bad, 'M1 3001자 거절';
  assert (select published_at is null from consent_texts where id = t1), 'M1b 거절이면 게시 안 됨';
  -- 알리지 않고 게시(안내문 없음)
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'deploy_note', 'x'));
  assert (select notify = 'none' and notice_message is null from consent_texts where id = t1), 'M2 기본 notify=none, 안내문 없음';
  -- 게시 안 된 판 거절
  t2 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '나'))->>'id')::uuid;
  bad := false; begin perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t2)); exception when others then bad := sqlerrm like '%text_not_published%'; end;
  assert bad, 'N1 게시 안 된 판 거절';
  -- 성공: 본문, 시행일, 버전, 해시는 그대로
  select body_sha256 into h from consent_texts where id = t1;
  r := cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t1, 'notice_message', '안내'));
  rule10 := greatest(now(), ((today + 33)::timestamp + interval '10 hours') at time zone 'Asia/Seoul');
  assert (select notify = 'consenters' and not notify_unfavorable and notify_at = ((today + 33)::timestamp + interval '10 hours') at time zone 'Asia/Seoul' and notice_message = '안내' from consent_texts where id = t1), 'N2 고지 열 저장, 규칙 시각 7일 전 10시';
  assert (select body = '가' and effective_on = today + 40 and body_sha256 = h and version = to_char(today + 40, 'YYYYMMDD') || '-1' from consent_texts where id = t1), 'N3 본문과 시행일과 버전과 해시 그대로';
  assert (r->>'notify_at')::timestamptz = (select notify_at from consent_texts where id = t1), 'N3b 응답이 저장값';
  assert (select payload->>'unfavorable' = 'false' and payload->>'has_message' = 'true' and payload->>'item_id' = i::text and payload->>'visibility' = 'internal' and payload ? 'notify_at' from events where type = 'consent.text_notice_scheduled' and aggregate_id = t1), 'N4 이벤트';
  -- 다시 부르면 거절
  bad := false; begin perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t1)); exception when others then bad := sqlerrm like '%notice_exists%'; end;
  assert bad, 'N5 이미 고지됨 거절';
  -- 불리한 변경은 30일 전, send_at: now 와 ISO(규칙 이내), 늦으면 거절
  t3 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '다'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t3, 'deploy_note', 'x'));
  perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t3, 'unfavorable', true, 'send_at', 'now'));
  assert (select notify_unfavorable and notify_at <= now() + interval '1 second' and notice_message is null from consent_texts where id = t3), 'S1 send_at=now 는 지금';
  t4 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '라'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t4, 'deploy_note', 'x'));
  bad := false; begin perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t4, 'send_at', (now() + interval '60 days')::text)); exception when others then bad := sqlerrm like '%notify_too_close%'; end;
  assert bad, 'S2 규칙 시각보다 늦은 send_at 거절';
  perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t4, 'send_at', (now() + interval '1 day')::text));
  assert (select abs(extract(epoch from notify_at - (now() + interval '1 day'))) < 5 from consent_texts where id = t4), 'S3 규칙 안의 send_at 은 그대로';
  -- 규칙 시각이 지난 판(시행일 3일 뒤, 7일 규칙)과 시행일이 지난 판 거절
  t5 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 3, 'body', '마'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t5, 'deploy_note', 'x'));
  bad := false; begin perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t5)); exception when others then bad := sqlerrm like '%notify_too_close%'; end;
  assert bad, 'D1 규칙 시각이 지났으면 거절';
  t5 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today, 'body', '바'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t5, 'deploy_note', 'x'));
  bad := false; begin perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t5)); exception when others then bad := sqlerrm like '%text_effective_passed%'; end;
  assert bad, 'D2 시행일이 오늘 이하면 거절';
  -- 다른 워크스페이스의 판은 못 찾는다
  bad := false; begin perform cmd_consent(gen_random_uuid(), a, 'text_notify', jsonb_build_object('text_id', t4)); exception when others then bad := sqlstate = 'P0002'; end;
  assert bad, 'W1 남의 워크스페이스 거절';
  -- 게시한 판은 여전히 직접 고칠 수 없다
  bad := false; begin perform set_config('quiry.consent_cmd', '1', true); update consent_texts set body = 'z' where id = t1; exception when others then bad := true; end;
  assert bad, 'G1 게시한 판 수정 금지 유지';
  -- 게시 때 안내문과 함께 알려요
  t5 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '사'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t5, 'deploy_note', 'x', 'notify', 'consenters', 'notice_message', '게시 안내'));
  assert (select notice_message = '게시 안내' and notify = 'consenters' from consent_texts where id = t5), 'P1 게시 때 안내문 저장';
  -- 바뀐 이유: 게시 때 저장, 붙일 때 저장, 직접 쓰기, 목록 밖 코드와 길이 거절
  assert (select notice_reason is null and notice_reason_text is null from consent_texts where id = t5), 'R0 이유 없음';
  t5 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '아'))->>'id')::uuid;
  foreach h in array array['{"notice_reason":"etc"}', '{"notice_reason":"custom"}', '{"notice_reason":"law","notice_reason_text":"x"}', '{"notice_reason_text":"x"}'] loop
    bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t5, 'deploy_note', 'x') || h::jsonb); exception when others then bad := sqlerrm like '%notice_reason_invalid%'; end;
    assert bad, 'R1 거절 ' || h;
  end loop;
  bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t5, 'deploy_note', 'x', 'notice_reason', 'custom', 'notice_reason_text', repeat('가', 201))); exception when others then bad := sqlerrm like '%notice_reason_too_long%'; end;
  assert bad, 'R2 201자 거절';
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t5, 'deploy_note', 'x', 'notify', 'consenters', 'notice_reason', 'law'));
  assert (select notice_reason = 'law' and notice_reason_text is null from consent_texts where id = t5), 'R3 게시 때 코드 저장';
  t5 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', today + 40, 'body', '자'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t5, 'deploy_note', 'x'));
  perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t5, 'notice_reason', 'custom', 'notice_reason_text', E' 환불 방식이\n바뀌었어요 '));
  assert (select notice_reason = 'custom' and notice_reason_text = '환불 방식이 바뀌었어요' from consent_texts where id = t5), 'R4 게시한 판에 직접 쓴 이유 저장';
  -- 약관 고지 예약 취소: 발송과 안 나간 기록이 지워지고 판은 고지 없음으로 돌아가 다시 걸 수 있다
  c := gen_random_uuid(); insert into contacts (id, workspace_id, name) values (c, w, '가');
  at0 := (select notify_at from consent_texts where id = t5);
  r := cmd_send_group_add(w, '{"type":"system"}', 'change', t5::text, '변경', jsonb_build_array(jsonb_build_object('id', 'CAAAAAAAAAAAAAAA', 'contact_id', c, 'email', 'a@x.co')), at0);
  g := (r->>'send_id')::uuid;
  perform cmd_consent_notice_change(w, '{"type":"system"}', g, t5::text, i);
  perform cmd_send_cancel(w, '{"type":"system"}', g);
  assert (select deleted_at is not null and status = 'canceled' from sends where id = g), 'C1 고지 발송은 초안으로 남지 않는다';
  assert not exists (select 1 from send_recipients where send_id = g) and not exists (select 1 from consent_notices where cycle_key = t5::text), 'C2 받는 사람과 안 나간 기록 삭제';
  assert (select notify = 'none' and notify_at is null and notice_reason is null and body = '자' and published_at is not null from consent_texts where id = t5), 'C3 판은 고지 없음, 본문은 그대로';
  assert (select count(*) from events where type = 'consent.text_notice_canceled' and aggregate_id = t5) = 1 and (select payload->>'group_kind' = 'change' from events where type = 'send.canceled' and aggregate_id = g), 'C4 이벤트';
  perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t5, 'notice_reason', 'law'));
  r := cmd_send_group_add(w, '{"type":"system"}', 'change', t5::text, '변경', jsonb_build_array(jsonb_build_object('id', 'CBBBBBBBBBBBBBBB', 'contact_id', c, 'email', 'a@x.co')), at0);
  assert (r->>'created')::boolean and (select status = 'scheduled' and scheduled_at = at0 from sends where id = (r->>'send_id')::uuid), 'C5 다시 걸면 새 예약';
  assert (cmd_consent_notice_change(w, '{"type":"system"}', (r->>'send_id')::uuid, t5::text, i)->>'recorded')::int = 1, 'C6 안내 기록도 다시 남는다';
  update sends set status = 'sending' where id = (r->>'send_id')::uuid;
  bad := false; begin perform cmd_send_cancel(w, '{"type":"system"}', (r->>'send_id')::uuid); exception when others then bad := sqlerrm like '%send_not_scheduled%'; end;
  assert bad and (select notify = 'consenters' from consent_texts where id = t5), 'C7 보내기 시작한 고지는 취소되지 않는다';
  -- 일반 발송의 취소는 그대로 임시 저장으로 돌아간다
  insert into sends (workspace_id, status, subject, scheduled_at) values (w, 'scheduled', '일반', now() + interval '1 day') returning id into g;
  perform cmd_send_cancel(w, '{"type":"system"}', g);
  assert (select status = 'draft' and deleted_at is null and scheduled_at is null from sends where id = g), 'C8 일반 발송은 임시 저장';
  raise notice 'ok consent notify';
end $$;
