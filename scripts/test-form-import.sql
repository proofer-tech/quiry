-- form_responses 가져오기 시험: 반영, 되돌리기, 알림 제외, 이벤트 표지, 한도, 대화 열기. 기초 테이블은 뼈대로 만든다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid(), plan text default 'free');
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, show_in_app boolean, page_slug text, created_at timestamptz default now());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, memo text, external_id text, merged_into uuid, locked_at timestamptz,
  last_seen_at timestamptz, created_at timestamptz default now());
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
-- 권한: 대화 답장 권한이 없는 계정(00..02)을 하나 둔다
create function account_has_permission(a uuid, w uuid, k text) returns boolean language sql as $$ select not (a = '00000000-0000-0000-0000-000000000002' and k = 'conversation.reply') $$;
\i supabase/migrations/20261204010000_forms.sql
\i supabase/migrations/20261201070000_data_import.sql
\i :limitsql
create trigger contacts_limit before insert on contacts for each row execute function contacts_plan_limit();
\i supabase/migrations/20261204060000_conversation_opened_form.sql
\i supabase/migrations/20261204120000_form_responses_import.sql
-- 알림, 웹훅 방송 경로 뼈대: 방송 함수가 불린 횟수를 센다(imported 이벤트는 불리면 안 된다)
create schema pgmq; create function pgmq.send(q text, m jsonb) returns void language sql as $$ select 1 $$;
create schema realtime; create table bcast (n serial, type text); create function realtime.send(p jsonb, t text, topic text, pv boolean) returns void language sql as $$ insert into bcast (type) values (t) $$;
create function public.wake_worker(k text) returns void language sql as $$ select 1 $$;
create trigger events_after after insert on events for each row execute function on_event_inserted();

do $$ declare w uuid; s uuid; a uuid := '00000000-0000-0000-0000-000000000001'; a2 uuid := '00000000-0000-0000-0000-000000000002'; f uuid; imp uuid; old uuid; r jsonb; u jsonb; rid uuid; cv jsonb; nb int;
begin
  insert into accounts (id) values (a), (a2);
  insert into workspaces (plan) values ('free') returning id into w;
  insert into widgets (workspace_id) values (w) returning id into s;
  insert into forms (workspace_id, widget_id, title) values (w, s, '문의') returning id into f;
  insert into contacts (workspace_id, name) values (w, '기존') returning id into old;
  insert into contact_identities (workspace_id, contact_id, kind, value) values (w, old, 'email', 'old@x.com');

  begin perform cmd_import_begin(a, w, 'form_responses', 'r.csv', 'console', null); assert false, '설문 없이 거절'; exception when others then assert sqlerrm = 'form_not_found', sqlerrm; end;
  imp := cmd_import_begin(a, w, 'form_responses', 'r.csv', 'console', f);
  nb := (select count(*) from bcast);
  r := cmd_import_chunk(a, imp, 0, jsonb_build_array(
    jsonb_build_object('t','c_new','ref','n1','name','새손님','emails',jsonb_build_array('new@x.com')),
    jsonb_build_object('t','resp','contact','n1','answers',jsonb_build_object('q','a'),'submitted_at','2026-01-02T03:04:05Z'),
    jsonb_build_object('t','c_upd','id',old,'phones',jsonb_build_array('01012345678')),
    jsonb_build_object('t','resp','contact',old::text,'answers','{}'::jsonb,'submitted_at','2026-02-03T00:00:00Z'),
    jsonb_build_object('t','resp','answers','{}'::jsonb,'submitted_at','2026-03-03T00:00:00Z')));
  assert (r->>'responses')::int = 3 and (r->>'contacts_new')::int = 1 and (r->>'contacts_updated')::int = 1, r::text;
  u := cmd_import_finish(a, imp, 2);
  assert (u->>'responses')::int = 3 and (u->>'skipped')::int = 2, u::text;
  assert (select count(*) from form_responses where import_id = imp and form_id = f) = 3, '응답 3행, import_id';
  assert (select submitted_at from form_responses where import_id = imp and answers->>'q' = 'a') = '2026-01-02T03:04:05Z', '원래 제출 시각 보존';
  assert (select count(*) from conversations) = 0, '대화는 열리지 않는다';
  assert (select count(*) from form_responses where import_id = imp and conversation_id is not null) = 0, '응답에 대화 없음(답장 필요 필터에 안 잡힌다)';
  assert (select count(*) from events where type = 'conversation.opened') = 0, 'conversation.opened 없음';
  assert (select count(*) from events where type = 'form.response.created') = 3, '응답마다 이벤트';
  assert (select count(*) from events where type = 'contact.created') = 1 and (select count(*) from events where type = 'contact.updated') = 1, '고객 이벤트';
  assert (select bool_and(payload->>'imported' = 'true' and payload->>'import_id' = imp::text and payload->>'visibility' = 'internal')
    from events where type in ('form.response.created', 'contact.created', 'contact.updated')), '건마다 표지';
  assert (select payload->>'form_id' = f::text and payload->>'response_id' is not null and payload->>'submitted_at' is not null and payload ? 'contact_id'
    from events where type = 'form.response.created' limit 1), '응답 이벤트 payload';
  assert (select payload->>'kind' = 'form_responses' and payload->>'form_id' = f::text and (payload->>'responses')::int = 3 and (payload->>'contacts_new')::int = 1
    and (payload->>'contacts_updated')::int = 1 and (payload->>'skipped')::int = 2 from events where type = 'import.applied'), 'import.applied payload';
  assert (select count(*) from bcast) - nb = 1 and (select type from bcast order by n desc limit 1) = 'import.applied', '가져온 이벤트는 방송하지 않는다';

  select id into rid from form_responses where import_id = imp and answers->>'q' = 'a';
  begin perform cmd_form_response_open(a2, rid); assert false, '권한 거절'; exception when others then assert sqlerrm = 'forbidden:conversation.reply', sqlerrm; end;
  begin perform cmd_form_response_open(a, (select id from form_responses where import_id = imp and contact_id is null)); assert false, '고객 없음 거절';
  exception when others then assert sqlerrm = 'response_no_contact', sqlerrm; end;
  cv := cmd_form_response_open(a, rid);
  assert (select conversation_id from form_responses where id = rid) = (cv->>'conversation_id')::uuid, '응답이 대화를 가리킨다';
  assert (select payload->>'started_via' = 'form' and payload->>'form_id' = f::text and payload->>'response_id' = rid::text and payload->>'imported' = 'true'
    from events where type = 'conversation.opened'), 'conversation.opened payload';
  assert (cmd_form_response_open(a, rid)->>'already') = 'true', '두 번 열지 않는다';
  assert (select count(*) from conversations) = 1, '대화 1개';

  u := cmd_import_undo(a, imp);
  assert (u->>'removed_contacts')::int = 0 and (u->>'kept_contacts')::int = 1, '대화가 붙은 새 고객은 둔다: ' || u::text;
  assert (select count(*) from form_responses where import_id = imp) = 0, '응답이 사라진다';
  assert exists (select 1 from contacts where id = old), '기존 고객은 남는다';
  assert (select count(*) from events where type = 'import.undone' and payload->>'kind' = 'form_responses' and payload->>'form_id' = f::text and (payload->>'removed_responses')::int = 3) = 1, 'import.undone';
  begin perform cmd_import_undo(a, imp); assert false, '두 번 되돌리기 거절'; exception when others then assert sqlerrm = 'import_already_undone', sqlerrm; end;
  imp := cmd_import_begin(a, w, 'form_responses', 'r2.csv', 'console', f);
  perform cmd_import_chunk(a, imp, 0, jsonb_build_array(jsonb_build_object('t','c_new','ref','n','name','둘째','emails',jsonb_build_array('n2@x.com')),
    jsonb_build_object('t','resp','contact','n','answers','{}'::jsonb,'submitted_at','2026-01-01T00:00:00Z')));
  perform cmd_import_finish(a, imp, 0);
  assert exists (select 1 from contacts where name = '둘째' and import_id = imp), '새 고객이 생겼다';
  u := cmd_import_undo(a, imp);
  assert (u->>'removed_contacts')::int = 1 and not exists (select 1 from contacts where name = '둘째'), '새 고객이 사라진다';
  assert not exists (select 1 from form_responses where import_id = imp), '응답이 사라진다(2)';

  insert into contacts (workspace_id) select w from generate_series(1, 1000 - (select count(*) from contacts where workspace_id = w and merged_into is null));
  imp := cmd_import_begin(a, w, 'form_responses', 'r3.csv', 'console', f);
  r := cmd_import_chunk(a, imp, 0, jsonb_build_array(jsonb_build_object('t','c_new','ref','n','name','한도밖','emails',jsonb_build_array('n3@x.com')),
    jsonb_build_object('t','resp','contact','n','answers','{}'::jsonb,'submitted_at','2026-01-01T00:00:00Z')));
  assert (r->>'locked')::int = 1, '한도 밖 새 고객은 잠긴다: ' || r::text;
  assert (select locked_at is not null from contacts where name = '한도밖'), 'locked_at';
  assert (select count(*) from events where type = 'contact.locked') = 1, 'contact.locked 이벤트';

  imp := cmd_import_begin(a, w, 'contacts', 'c.csv');
  begin perform cmd_import_chunk(a, imp, 0, jsonb_build_array(jsonb_build_object('t','resp','answers','{}'::jsonb,'submitted_at','2026-01-01T00:00:00Z'))); assert false, 'resp 는 form_responses 만';
  exception when others then assert sqlerrm = 'bad_import_op', sqlerrm; end;
  raise notice 'form-import sql ok';
end $$;
