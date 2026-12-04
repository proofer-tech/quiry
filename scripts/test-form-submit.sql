-- cmd_form_submit 시험. 기초 테이블 뼈대를 임시 DB 에 만들고 마이그레이션 forms, form_submit 을 적용해 돌린다.
-- 실행: sh scripts/test-form-submit.sh   (임시 postgres 를 띄워 끝나면 지운다)
\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid);
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, last_seen_at timestamptz, name text);
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, notify boolean default false, verified_at timestamptz, unique (workspace_id, kind, value));
create table devices (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, last_active_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid, page_url text,
  last_message_at timestamptz, last_message_preview text, last_message_sender text, operator_unread_count int default 0, contact_unread_count int default 0,
  contact_last_read_at timestamptz, status text default 'open');
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid, conversation_id uuid, sender_type text, sender_contact_id uuid, body text, created_at timestamptz default now());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid, payload jsonb);
create function preview(t text) returns text language sql as $$ select left(t, 80) $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_id, payload) values (ws, t, aid, p) $$;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
\i supabase/migrations/20261204010000_forms.sql
\i supabase/migrations/20261204020000_form_submit.sql
\i supabase/migrations/20261204030001_form_verify.sql
\i supabase/migrations/20261204040000_form_save.sql
\i supabase/migrations/20261204060000_conversation_opened_form.sql
\i supabase/migrations/20261204080001_form_question_settings.sql
\i supabase/migrations/20261204090000_form_page_url.sql
\i supabase/migrations/20261204110000_deleted_forms.sql
\i supabase/migrations/20261204160001_form_submit_contact.sql

do $$ declare w uuid; s uuid; c uuid; d uuid; f uuid; r jsonb; n int; begin
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id) values (w) returning id into s;
  insert into contacts (workspace_id) values (w) returning id into c;
  insert into devices (workspace_id, contact_id) values (w, c) returning id into d;
  insert into forms (workspace_id, widget_id, title) values (w, s, '문의') returning id into f;

  r := cmd_form_submit(d, f, '{"name":"하나"}', '이름: 하나', 'https://x/', false, 'iphash');
  assert (select count(*) from form_responses where form_id = f) = 1, '응답 1행';
  assert (select count(*) from conversations where form_id = f) = 1, '대화 1개, 시작점 = 설문 id';
  assert (select count(*) from conversations where id = (r->>'conversation_id')::uuid and form_id = f) = 1, '응답이 가리키는 대화';
  assert (select count(*) from events where type = 'conversation.opened' and payload->>'form_id' = f::text) = 1, '새 문의 이벤트 1건';
  assert (select count(*) from events where type = 'message.created' and payload->>'form_id' = f::text) = 1, '메시지 이벤트(알림 대상 아님, 같은 대화로 묶임)';
  assert (select payload->>'started_via' from events where type = 'conversation.opened' and payload->>'form_id' = f::text) = 'form', 'started_via=form';
  assert (select payload->>'response_id' from events where type = 'conversation.opened' and payload->>'form_id' = f::text) = (select id::text from form_responses where form_id = f), 'response_id';
  -- 일반 채팅: 기존 필드 그대로, started_via=chat, form_id 와 response_id 는 null
  perform emit_event(w, 'conversation.opened', 'conversation', gen_random_uuid(), '{}', '{"conversation_id":"x","contact_id":"y","widget_id":"z"}');
  assert (select payload->>'started_via' = 'chat' and payload->'form_id' = 'null'::jsonb and payload->'response_id' = 'null'::jsonb and payload->>'widget_id' = 'z' from events where type = 'conversation.opened' and payload->>'conversation_id' = 'x'), '채팅 payload';
  assert (select contact_id from form_responses where form_id = f) is null, '확인 안 된 응답은 고객 연결 없음';
  assert (select contact_id from conversations where form_id = f) = c, '대화는 기기의 고객';

  r := cmd_form_submit(d, f, '{}', '', null, true, null);
  assert (select count(*) from form_responses where form_id = f and contact_id = c and contact_verified) = 1, '확인된 제출은 그 고객에 잇는다';

  update forms set status = 'locked' where id = f;
  begin perform cmd_form_submit(d, f, '{}', 'x', null, false, null); assert false, '잠김은 거부';
  exception when others then assert sqlerrm = 'form_closed:locked', sqlerrm; end;
  update forms set status = 'archived' where id = f;
  begin perform cmd_form_submit(d, f, '{}', 'x', null, false, null); assert false, '보관됨은 거부';
  exception when others then assert sqlerrm = 'form_closed:archived', sqlerrm; end;
  assert (select count(*) from form_responses where form_id = f) = 2, '거부된 제출은 응답 행이 안 생긴다';
  assert (select count(*) from conversations where form_id = f) = 2, '대화도 안 생긴다';
  -- 한 사람당 하나: 같은 연락처 둘째 제출은 거부, 임시저장은 제출하면 지운다
  update forms set status = 'open', one_per_person = true where id = f;
  insert into form_responses (form_id, workspace_id, widget_id, answers, draft, contact_id) select f, workspace_id, widget_id, '{"a":"1"}', true, c from forms where id = f;
  begin insert into form_responses (form_id, workspace_id, widget_id, answers, draft, contact_id) select f, workspace_id, widget_id, '{}', true, c from forms where id = f;
    assert false, '임시저장은 설문 x 고객 하나'; exception when unique_violation then null; end;
  delete from form_responses where form_id = f;
  perform cmd_form_submit(d, f, '{}', 'x', null, true, null);
  begin perform cmd_form_submit(d, f, '{}', 'x', null, true, null); assert false, '둘째는 거부';
  exception when others then assert sqlerrm = 'already_responded', sqlerrm; end;
  assert (select count(*) from form_responses where form_id = f and not draft) = 1, '둘째 응답 행 없음';
  update forms set one_per_person = false where id = f;
  r := cmd_form_submit(d, f, '{}', '', 'https://site.example/p?a=1#v=%7B%22x%22%3A1%7D', false, null);
  assert (select page_url from conversations where id = (r->>'conversation_id')::uuid) = 'https://site.example/p?a=1', 'page_url 해시 제거';
  r := cmd_form_submit(d, f, '{}', '', '#v=1', false, null);
  assert (select page_url from conversations where id = (r->>'conversation_id')::uuid) is null, '해시만 있으면 null';
  update forms set one_per_person = true where id = f;
  -- 질문 저장: 순서 보존, 키 중복 거부(거부되면 기존 질문 유지)
  perform cmd_form_save((select workspace_id from forms where id = f), f, '새 제목',
    '[{"key":"b","kind":"email","label":"B"},{"key":"a","kind":"single_choice","label":"A","options":["x","y"],"hidden":true}]');
  assert (select string_agg(key, ',' order by position) from form_questions where form_id = f) = 'b,a', '질문 순서';
  assert (select title from forms where id = f) = '새 제목', '제목';
  begin perform cmd_form_save((select workspace_id from forms where id = f), f, 't', '[{"key":"a","kind":"email"},{"key":"a","kind":"phone"}]');
    assert false, '키 중복은 거부'; exception when others then assert sqlerrm = 'duplicate_key:a', sqlerrm; end;
  assert (select count(*) from form_questions where form_id = f) = 2, '거부되면 기존 질문 유지';
  -- 질문 설정 네 가지: 저장, 기본값, 범위 밖 값은 check 로 거절
  perform cmd_form_save((select workspace_id from forms where id = f), f, 't',
    '[{"key":"a","kind":"short_text","max_length":30},{"key":"b","kind":"single_choice","options":["x"],"display":"select","allow_other":true},{"key":"c","kind":"multi_choice","options":["x"],"max_choices":2},{"key":"d","kind":"email"}]');
  assert (select max_length from form_questions where form_id = f and key = 'a') = 30, 'max_length';
  assert (select display || allow_other::text from form_questions where form_id = f and key = 'b') = 'selecttrue', 'display, allow_other';
  assert (select max_choices from form_questions where form_id = f and key = 'c') = 2, 'max_choices';
  assert (select display || allow_other::text || coalesce(max_length::text, 'n') from form_questions where form_id = f and key = 'd') = 'buttonsfalsen', '기본값';
  begin perform cmd_form_save((select workspace_id from forms where id = f), f, 't', '[{"key":"a","kind":"short_text","max_length":5000}]');
    assert false, '범위 밖 거부'; exception when check_violation then null; end;
  -- 예약 키 답 반영(20261204160001): 이름은 비어 있을 때만 채우고, 이메일과 휴대폰은 연락처로 더하며, 바뀐 칸을 contact.updated(via form)로 낸다
  update forms set one_per_person = false where id = f;
  delete from events;
  perform cmd_form_submit(d, f, '{}', 'x', null, false, null, ' 김하나 ', 'a@b.co', '+821012345678');
  assert (select name from contacts where id = c) = '김하나', '이름이 비어 있으면 채운다';
  assert (select count(*) from contact_identities where contact_id = c and kind = 'email' and value = 'a@b.co' and notify) = 1, '이메일 연락처(알림 켜짐)';
  assert (select count(*) from contact_identities where contact_id = c and kind = 'phone') = 1, '휴대폰 연락처';
  assert (select payload->>'via' = 'form' and payload->'fields' = '["name","email","phone"]'::jsonb from events where type = 'contact.updated'), 'contact.updated via form';
  delete from events;
  perform cmd_form_submit(d, f, '{}', 'x', null, false, null, '다른이름', 'a@b.co', '+821012345678');
  assert (select name from contacts where id = c) = '김하나', '이미 있는 이름은 덮지 않는다';
  assert (select count(*) from contact_identities where contact_id = c) = 2, '같은 연락처는 다시 더하지 않는다';
  assert (select count(*) from events where type = 'contact.updated') = 0, '바뀐 것이 없으면 이벤트 없음';
  delete from forms where id = f;
  assert (select count(*) from deleted_forms where id = f and workspace_id = w) = 1, '지운 설문 id 기록';
  raise notice 'form-submit sql ok';
end $$;

-- 예약 키 이동 마이그레이션(20261204160000): reply_contact 이메일은 email 로, 이름 종류는 name 으로, 목표 키가 이미 있으면 옮기지 않는다. 응답 키도 같이 바꾼다
do $$ declare w uuid; s uuid; f1 uuid; f2 uuid; begin
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id) values (w) returning id into s;
  insert into forms (workspace_id, widget_id, title) values (w, s, 'A') returning id into f1;
  insert into forms (workspace_id, widget_id, title) values (w, s, 'B') returning id into f2;
  insert into form_questions (form_id, position, kind, key, reply_contact) values
    (f1, 0, 'name', 'company', false), (f1, 1, 'email', 'mail', true), (f1, 2, 'phone', 'tel', false),
    (f2, 0, 'email', 'mail', true), (f2, 1, 'short_text', 'email', false), (f2, 2, 'name', 'name', false);
  insert into form_responses (form_id, workspace_id, widget_id, submitted_at, answers) values (f1, w, s, now(), '{"company":"주식회사","mail":"a@b.co"}');
  insert into form_responses (form_id, workspace_id, widget_id, submitted_at, answers) values (f2, w, s, now(), '{"mail":"c@d.co"}');
end $$;
\i supabase/migrations/20261204160000_form_reserved_keys.sql
\i supabase/migrations/20261204160000_form_reserved_keys.sql
do $$ begin
  assert (select string_agg(key, ',' order by position) from form_questions where form_id = (select id from forms where title = 'A')) = 'name,email,tel', '이름 종류와 reply_contact 이메일만 옮긴다(전화는 reply_contact 가 아니라 그대로)';
  assert (select string_agg(key, ',' order by position) from form_questions where form_id = (select id from forms where title = 'B')) = 'mail,email,name', '목표 키가 이미 있으면 옮기지 않는다(충돌)';
  assert (select answers from form_responses where form_id = (select id from forms where title = 'A')) = '{"name":"주식회사","email":"a@b.co"}', '응답 키도 옮긴다';
  raise notice 'reserved-keys migration ok';
end $$;
