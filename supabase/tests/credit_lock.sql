-- 잔액 0 처리 시험(티켓 1c6fe129). plans, credit_ledger, credit_deduct_points, credit_lock 마이그레이션을 적용한 DB 에서 psql -v ON_ERROR_STOP=1 -f 로 돌린다. 마지막에 rollback.
begin;
create or replace function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL % (got %, want %)', msg, a, b; end if; raise notice 'ok %', msg; end $$;
\set ws '00000000-0000-0000-0000-0000000000a1'
\set pt '00000000-0000-0000-0000-0000000000a2'
insert into workspaces (id, slug, name, plan) values (:'ws', 't9b-free', 'f', 'free'), (:'pt', 't9b-partner', 'p', 'partner');
select credit_monthly('2027-01-01 00:00+09', true);
update credit_buckets set expires_at = '2099-01-01' where workspace_id in (:'ws', :'pt');
-- Free 를 120 만 남기고 쓴 상태로 만든다
update credit_buckets set remaining = 120 where workspace_id = :'ws';
update workspaces set credit_balance = 120 where id = :'ws';
insert into widgets (id, workspace_id, name, key) values ('00000000-0000-0000-0000-0000000000b1', :'ws', 'w', 't9bkey');
insert into contacts (id, workspace_id) values ('00000000-0000-0000-0000-0000000000c1', :'ws');
insert into conversations (id, workspace_id, widget_id, contact_id) values
  ('00000000-0000-0000-0000-0000000000d1', :'ws', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000d2', :'ws', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000d3', :'ws', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1');
-- 사전 차단 판정
select pg_temp.eq(credit_short(:'ws', 'send_mail', 12), 0::bigint, '120 으로 메일 12통은 된다');
select pg_temp.eq(credit_short(:'ws', 'send_mail', 13), 10::bigint, '메일 13통은 10 모자란다');
select pg_temp.eq(credit_short(:'pt', 'send_mail', 99999), 0::bigint, 'Partner 는 막지 않는다');
-- 첫 대화는 90 차감(남은 30), 두 번째 대화 90 은 모자라 받아 두고 잠근다
insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body) values (:'ws', '00000000-0000-0000-0000-0000000000d1', 'contact', '00000000-0000-0000-0000-0000000000c1', 'a');
select pg_temp.eq((select locked_at is null from conversations where id = '00000000-0000-0000-0000-0000000000d1'), true, '첫 대화는 열려 있다');
insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body) values (:'ws', '00000000-0000-0000-0000-0000000000d2', 'contact', '00000000-0000-0000-0000-0000000000c1', 'b');
select pg_temp.eq((select deduct_state from conversations where id = '00000000-0000-0000-0000-0000000000d2'), 'pending', '두 번째 대화 pending');
select pg_temp.eq((select locked_at is not null from conversations where id = '00000000-0000-0000-0000-0000000000d2'), true, '두 번째 대화 locked_at');
select pg_temp.eq((select count(*) from messages where conversation_id = '00000000-0000-0000-0000-0000000000d2'), 1::bigint, '메시지는 받아 둔다');
-- 설문 응답 30 은 남은 30 으로 된다. 한 번 더는 잠긴다
insert into forms (id, workspace_id, widget_id, title) values ('00000000-0000-0000-0000-0000000000f1', :'ws', '00000000-0000-0000-0000-0000000000b1', 'f');
insert into form_responses (form_id, workspace_id, widget_id, draft, submitted_at) values ('00000000-0000-0000-0000-0000000000f1', :'ws', '00000000-0000-0000-0000-0000000000b1', false, now());
insert into form_responses (form_id, workspace_id, widget_id, draft, submitted_at) values ('00000000-0000-0000-0000-0000000000f1', :'ws', '00000000-0000-0000-0000-0000000000b1', false, now());
select pg_temp.eq((select count(*) from form_responses where workspace_id = :'ws' and locked_at is not null), 1::bigint, '둘째 응답만 잠금');
-- 동의는 잔액 0 에서도 저장된다(잠금만)
set local quiry.consent_cmd = '1';
insert into consent_items (id, workspace_id, widget_id, name) values ('00000000-0000-0000-0000-0000000000aa', :'ws', '00000000-0000-0000-0000-0000000000b1', 'p');
insert into consent_events (workspace_id, contact_id, item_id, kind) values (:'ws', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000aa', 'granted');
insert into consent_events (workspace_id, contact_id, item_id, kind) values (:'ws', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000aa', 'withdrawn');
select pg_temp.eq((select count(*) from consent_events where workspace_id = :'ws'), 2::bigint, '동의와 철회 모두 저장');
select pg_temp.eq((select count(*) from consent_events where workspace_id = :'ws' and locked_at is not null), 1::bigint, '동의만 잠금(철회는 잠그지 않음)');
select pg_temp.eq(credit_available(:'ws'), 0::bigint, '잔액 0');
select pg_temp.eq(credit_short(:'ws', 'send_mail', 1), 10::bigint, '잔액 0 이면 메일 1통이 막힌다');
-- 링크: 앱(recordClick)은 credit_available 이 0 이면 3초 화면으로 보내고(direct false) 그 클릭은 차감하지 않는다. 한도 없는 플랜은 null 이라 계속 바로 이동한다
select pg_temp.eq(credit_available(:'pt'), null::bigint, 'Partner 는 null(바로 이동 유지)');
insert into links (id, workspace_id, hash, name, target_url, skip_screen) values ('00000000-0000-0000-0000-000000000101', :'ws', 'creditlk1', 'l', 'https://a.example', true);
insert into link_clicks (id, link_id, workspace_id, visitor, direct) values ('clickzero01', '00000000-0000-0000-0000-000000000101', :'ws', 'v', credit_available(:'ws') > 0);
select credit_link_clicks();
select pg_temp.eq((select deduct_state from link_clicks where id = 'clickzero01'), 'none', '잔액 0 에서 3초 화면으로 간 클릭은 차감하지 않음');
-- 80%, 100% 이벤트는 한 번씩
select pg_temp.eq((select count(*) from events where workspace_id = :'ws' and type = 'workspace.credit_threshold' and payload->>'level' = '80'), 1::bigint, '80% 이벤트 한 번');
select pg_temp.eq((select count(*) from events where workspace_id = :'ws' and type = 'workspace.credit_threshold' and payload->>'level' = '100'), 1::bigint, '100% 이벤트 한 번');
select pg_temp.eq(credits_unlock(:'ws'), 0::bigint::int, '잔액 0 에서는 풀리지 않는다');
-- 충전(grant 묶음 100)이 생기면 잠긴 순서대로 풀린다: 대화 90 은 풀리고 남은 10 으로 응답 30 은 모자라 거기서 멈춘다(순서 보존)
insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at) values (:'ws', 'grant', 100, 100, '2099-01-01');
update workspaces set credit_balance = credit_balance + 100 where id = :'ws';
select pg_temp.eq((select count(*) from conversations where workspace_id = :'ws' and locked_at is not null), 0::bigint, '대화 풀림');
select pg_temp.eq((select count(*) from form_responses where workspace_id = :'ws' and locked_at is not null), 1::bigint, '응답은 모자라 남음');
select pg_temp.eq((select count(*) from consent_events where workspace_id = :'ws' and locked_at is not null), 1::bigint, '응답 뒤의 동의도 순서대로 남음');
select pg_temp.eq((select count(*) from credit_ledger where reason = 'consume' and ref_id = '00000000-0000-0000-0000-0000000000d2'), 1::bigint, '풀면서 원장 한 줄');
select pg_temp.eq((select deduct_state from conversations where id = '00000000-0000-0000-0000-0000000000d2'), 'paid', '풀린 대화 paid');
-- 다음 지급(25)으로 10 + 25 = 35: 응답 30 과 동의 1 이 풀린다
insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at) values (:'ws', 'grant', 25, 25, '2099-01-01');
select pg_temp.eq((select count(*) from form_responses where workspace_id = :'ws' and locked_at is not null), 0::bigint, '응답 풀림');
select pg_temp.eq((select count(*) from consent_events where workspace_id = :'ws' and locked_at is not null), 0::bigint, '동의 풀림');
select pg_temp.eq(credits_unlock(:'ws'), 0, '재실행해도 늘지 않음');
select pg_temp.eq((select count(*) from credit_ledger where workspace_id = :'ws' and reason = 'consume' and meter = 'conversation'), 2::bigint, '대화 원장 두 줄 그대로');
select pg_temp.eq((select count(*) from events where workspace_id = :'ws' and type = 'workspace.credits_unlocked'), 2::bigint, '풀림 이벤트 두 번');
rollback;
