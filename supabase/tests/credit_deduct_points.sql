-- 차감 지점 2 시험(티켓 9a097a4d). 로컬 DB 에 plans, credit_ledger, credit_deduct_points 마이그레이션을 적용한 뒤 psql -v ON_ERROR_STOP=1 -f 로 돌린다. 마지막에 rollback 한다.
begin;
create or replace function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL % (got %, want %)', msg, a, b; end if; raise notice 'ok %', msg; end $$;
create or replace function pg_temp.led(p_meter text) returns text language sql as $$
  select coalesce(string_agg(delta::text, ','), '-') from public.credit_ledger where reason = 'consume' and meter = p_meter $$;

insert into workspaces (id, slug, name, plan) values ('00000000-0000-0000-0000-0000000000a1', 't9a-free', 'f', 'free'), ('00000000-0000-0000-0000-0000000000a2', 't9a-partner', 'p', 'partner');
select credit_monthly('2027-01-01 00:00+09', true);
update credit_buckets set expires_at = '2099-01-01';
insert into widgets (id, workspace_id, name, key) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'w', 't9akey');
insert into contacts (id, workspace_id) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1');
insert into conversations (id, workspace_id, widget_id, contact_id) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1');

-- 대화: 운영자 메시지는 0, 방문자 첫 메시지에서 90, 두 번째 메시지는 늘지 않는다
insert into messages (workspace_id, conversation_id, sender_type, body) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'operator', 'hi');
select pg_temp.eq(pg_temp.led('conversation'), '-', '운영자 메시지는 차감 없음');
insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'contact', '00000000-0000-0000-0000-0000000000c1', 'q1');
select pg_temp.eq(pg_temp.led('conversation'), '-90', '대화 시작 -90');
insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'contact', '00000000-0000-0000-0000-0000000000c1', 'q2');
select pg_temp.eq(pg_temp.led('conversation'), '-90', '두 번째 메시지는 늘지 않음');
select pg_temp.eq((select deduct_state from conversations where id = '00000000-0000-0000-0000-0000000000d1'), 'paid', '대화 deduct_state paid');

-- 설문 응답: 초안은 0, 제출 30, 초안이 제출로 바뀌어도 한 번
insert into forms (id, workspace_id, widget_id, title) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'f');
insert into form_responses (id, form_id, workspace_id, widget_id, draft) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', true);
select pg_temp.eq(pg_temp.led('form_response'), '-', '초안은 차감 없음');
update form_responses set draft = false, submitted_at = now() where id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.eq(pg_temp.led('form_response'), '-30', '초안 제출 -30');
insert into form_responses (form_id, workspace_id, widget_id, draft, submitted_at) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', false, now());
select pg_temp.eq(pg_temp.led('form_response'), '-30,-30', '바로 제출 -30');
update form_responses set answers = '{"a":1}' where id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.eq(pg_temp.led('form_response'), '-30,-30', '다시 고쳐도 늘지 않음');

-- 동의: granted 1, withdrawn 0 (동의 기록은 cmd_consent 표지가 있어야 쓸 수 있다)
set local quiry.consent_cmd = '1';
insert into consent_items (id, workspace_id, widget_id, name) values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'p');
insert into consent_events (workspace_id, contact_id, item_id, kind) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000aa', 'granted');
insert into consent_events (workspace_id, contact_id, item_id, kind) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000aa', 'withdrawn');
select pg_temp.eq(pg_temp.led('consent'), '-1', '동의 -1, 철회는 0');

-- 링크 클릭: Free 링크와 3초 화면 링크 0, 화면을 끈 Partner 링크만 1 (잡 한 번에 묶음 한 줄)
insert into links (id, workspace_id, hash, name, target_url, skip_screen) values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000a1', 'freelink1', 'f', 'https://a.example', true),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000a2', 'partner01', 'p', 'https://a.example', false),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000a2', 'partner02', 'p2', 'https://a.example', true);
insert into link_clicks (id, link_id, workspace_id, visitor, direct) values
  ('clickfree01', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000a1', 'v', false),
  ('clickp3s001', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000a2', 'v', false),
  ('clickdir001', '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000a2', 'v', true),
  ('clickdir002', '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000a2', 'v', true);
select pg_temp.eq(pg_temp.led('link_click'), '-', '잡 전에는 차감 없음');
select credit_link_clicks();
select pg_temp.eq(pg_temp.led('link_click'), '-2', '직행 클릭 2건을 묶어 -2 한 줄');
select pg_temp.eq((select count(*) from link_clicks where deduct_state = 'none'), 2::bigint, 'Free, 3초 화면 링크는 none');
select credit_link_clicks();
select pg_temp.eq(pg_temp.led('link_click'), '-2', '잡 재실행해도 늘지 않음');
insert into link_clicks (id, link_id, workspace_id, visitor, direct) values ('clickdir003', '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000a2', 'v', true);
select credit_link_clicks();
select pg_temp.eq(pg_temp.led('link_click'), '-2,-1', '새 클릭만 다음 묶음');

-- 모자라면 pending 으로 받고 장부는 그대로
update credit_buckets set remaining = 0 where workspace_id = '00000000-0000-0000-0000-0000000000a1';
update workspaces set credit_balance = 0 where id = '00000000-0000-0000-0000-0000000000a1';
insert into form_responses (form_id, workspace_id, widget_id, draft, submitted_at) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', false, now());
select pg_temp.eq((select count(*) from form_responses where deduct_state = 'pending'), 1::bigint, '잔액 0 이면 pending 으로 받음');
select pg_temp.eq(pg_temp.led('form_response'), '-30,-30', '부족하면 원장 그대로');
-- 기존 행(이 마이그레이션 이전)은 none
select pg_temp.eq((select count(*) from information_schema.columns where column_name = 'deduct_state' and table_name in ('conversations', 'form_responses', 'consent_events', 'link_clicks')), 4::bigint, '열 4개');
rollback;
