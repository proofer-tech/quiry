-- 그룹 발송(20261216060001) 시험: 같은 종류와 기간이면 한 발송에 쌓이고, 받는 사람별 본문이 큐 소비 함수를 거쳐 보존된다. 기초 테이블은 뼈대로 만든다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), settings jsonb default '{}', contact_locked_at timestamptz);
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
\i supabase/migrations/20261216060001_send_group.sql

do $$
declare w uuid; a jsonb := '{"type":"system"}'; r jsonb; r2 jsonb; r3 jsonb; s uuid;
begin
  insert into workspaces default values returning id into w;
  r := cmd_send_group_add(w, a, 'result', '2026-W51', '처리 결과', jsonb_build_array(
    jsonb_build_object('id', 'GAAAAAAAAAAAAAAA', 'email', 'a@x.co', 'subject', 'A 님 결과', 'blocks', '[{"type":"text","text":"A"}]'::jsonb),
    jsonb_build_object('id', 'GBBBBBBBBBBBBBBB', 'email', 'b@x.co', 'subject', 'B 님 결과', 'blocks', '[{"type":"text","text":"B"}]'::jsonb)));
  s := (r->>'send_id')::uuid;
  assert (r->>'created')::boolean and (r->>'added')::int = 2, 'G1 새 그룹';
  -- 같은 종류와 기간은 같은 그룹, 다른 기간(다음 주)과 다른 종류는 새 그룹
  r2 := cmd_send_group_add(w, a, 'result', '2026-W51', '처리 결과', jsonb_build_array(jsonb_build_object('id', 'GCCCCCCCCCCCCCCC', 'email', 'c@x.co', 'subject', 'C 님 결과')));
  assert (r2->>'send_id')::uuid = s and not (r2->>'created')::boolean, 'G2 같은 기간은 같은 그룹';
  assert (select recipient_count from sends where id = s) = 3, 'G3 받는 사람 수가 쌓인다';
  r3 := cmd_send_group_add(w, a, 'result', '2026-W52', '처리 결과', jsonb_build_array(jsonb_build_object('id', 'GDDDDDDDDDDDDDDD', 'email', 'd@x.co')));
  assert (r3->>'send_id')::uuid <> s, 'G4 다음 주는 새 그룹';
  assert (cmd_send_group_add(w, a, 'reconfirm', '2026-W51', 'x', jsonb_build_array(jsonb_build_object('id', 'GEEEEEEEEEEEEEEE', 'email', 'e@x.co')))->>'send_id')::uuid <> s, 'G5 종류가 다르면 새 그룹';
  -- 같은 토큰을 다시 넣어도 한 번만 들어간다
  assert (cmd_send_group_add(w, a, 'result', '2026-W51', '처리 결과', jsonb_build_array(jsonb_build_object('id', 'GCCCCCCCCCCCCCCC', 'email', 'c@x.co')))->>'added')::int = 0, 'G6 중복 토큰';
  assert (select count(*) from events where type = 'send.created') = 3 and (select count(*) from events where type = 'send.group_added') = 5, 'G7 쓰기마다 이벤트';
  -- 센드 연동이 꺼져 있어도(send_is_on false) 그룹 발송은 시작한다. 받는 사람별 본문은 큐 소비 함수를 거쳐도 그대로다
  assert not send_is_on(w), 'G8 연동 꺼짐';
  assert cmd_send_begin(s), 'G8b 연동 꺼도 시작';
  assert (select subject from send_recipients where id = 'GAAAAAAAAAAAAAAA') = 'A 님 결과' and (select blocks->0->>'text' from send_recipients where id = 'GBBBBBBBBBBBBBBB') = 'B', 'G9 받는 사람별 본문';
  assert cmd_send_claim('GAAAAAAAAAAAAAAA') and cmd_send_claim('GBBBBBBBBBBBBBBB') and cmd_send_claim('GCCCCCCCCCCCCCCC');
  perform cmd_send_mark('GAAAAAAAAAAAAAAA', 'sent', 'pa'); perform cmd_send_mark('GBBBBBBBBBBBBBBB', 'sent', 'pb'); perform cmd_send_mark('GCCCCCCCCCCCCCCC', 'sent', 'pc');
  assert cmd_send_finish(s), 'G10 끝남';
  assert (select status from sends where id = s) = 'sent', 'G10b sent';
  -- 보낸 뒤 같은 기간에 한 명이 더 생기면 같은 그룹이 다시 보내는 중이 된다
  perform cmd_send_group_add(w, a, 'result', '2026-W51', '처리 결과', jsonb_build_array(jsonb_build_object('id', 'GFFFFFFFFFFFFFFF', 'email', 'f@x.co')));
  assert (select status from sends where id = s) = 'scheduled', 'G11 보낸 그룹에 더하면 다시 예약';
  assert cmd_send_begin(s), 'G11b 다시 시작';
  begin perform cmd_send_group_add(w, a, 'bogus', 'k', 'x', '[{}]'); assert false; exception when sqlstate 'P0001' then null; end;
  raise notice 'send group ok';
end $$;
