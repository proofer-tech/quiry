-- 개별팩 결제 시작과 더하기 시험(티켓 e8ecffe4). 저장소 루트에서: psql -v ON_ERROR_STOP=1 -f supabase/tests/app_pack_pay.sql <로컬 DB>
-- 마이그레이션을 이 파일이 직접 적용하고 마지막에 rollback 한다. 순서가 바뀐 두 경로 시험은 scripts/test-app-pack-race.sh.
begin;
\i supabase/migrations/20261225104000_app_pack_pay.sql
create or replace function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL % (got %, want %)', msg, a, b; end if; raise notice 'ok %', msg; end $$;
create or replace function pg_temp.notice(p_ws uuid, p_pay uuid, p_price int, p_mul text) returns text language sql as $$
  select payapp_process(payapp_receive(jsonb_build_object('pay_state', '4', 'var1', p_ws || ':apppack:' || p_pay, 'price', p_price::text, 'mul_no', p_mul), true)) $$;
create or replace function pg_temp.bal(p_ws uuid) returns bigint language sql as $$ select credit_balance from workspaces where id = p_ws $$;
create or replace function pg_temp.packs(p_ws uuid) returns text language sql as $$ select coalesce(string_agg(pack, ',' order by pack), '') from workspace_app_packs where workspace_id = p_ws $$;
\set a '00000000-0000-0000-0000-00000000e101'
\set b '00000000-0000-0000-0000-00000000e102'
\set c '00000000-0000-0000-0000-00000000e103'
\set d '00000000-0000-0000-0000-00000000e104'
insert into workspaces (id, slug, name, plan) values (:'a', 'ap-a', 'a', 'free'), (:'b', 'ap-b', 'b', 'free'), (:'c', 'ap-c', 'c', 'free'), (:'d', 'ap-d', 'd', 'free');
create temp table r (k text primary key, j jsonb);
update workspaces set credit_balance = 0 where id in (:'a', :'b', :'c', :'d');

-- 최소 금액 상수
select pg_temp.eq(app_pack_min_charge(), 1000, 'PayApp 최소 결제 금액 1,000원');

-- 금액은 app_packs 현재 값(chat/send 19,900 x 500000, form 14,900 x 400000, term/link 9,900 x 250000)에서 계산한 기대값이다.
-- A: 첫 시작 term + link = 19,800 + VAT 1,980
insert into r select 'a1', app_pack_charge_begin(:'a', array['link', 'term'], 21780, '2027-01-01 10:00+09');
select pg_temp.eq((select j->>'amount' from r where k = 'a1'), '21780', 'A 첫 시작 합계');
select pg_temp.eq((select j->>'vat' from r where k = 'a1'), '1980', 'A 첫 시작 VAT');
select pg_temp.eq((select j->>'credits' from r where k = 'a1'), '500000', 'A 첫 시작 크레딧은 매달 크레딧 전부');
select pg_temp.eq(app_pack_charge_begin(:'a', array['term', 'link'], 21781, '2027-01-01 11:00+09'), null::jsonb, 'p_expected 가 다르면 청구하지 않는다');
select pg_temp.eq(app_pack_charge_begin(:'a', array['term', 'link'], 21780, '2027-01-01 11:00+09'), null::jsonb, '두 번 누르기는 두 번째가 막힌다');
select pg_temp.eq((select count(*) from payments where workspace_id = :'a'), 1::bigint, 'A 결제 행은 하나');
select pg_temp.eq(pg_temp.packs(:'a'), '', '결제 전에는 아무것도 켜지 않는다');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'a1'), 'paid', 'MA1'), 'paid', 'A billPay 결과 paid');
select pg_temp.eq(pg_temp.packs(:'a'), 'link,term', 'A 팩 켜짐');
select pg_temp.eq(pg_temp.bal(:'a'), 500000::bigint, 'A 크레딧 500000');
select pg_temp.eq((select (pack_renews_at at time zone 'Asia/Seoul')::date::text from workspaces where id = :'a'), '2027-02-01', 'A 다음 결제일 2-1');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'a1'), 'paid', 'MA1'), 'paid', 'A 결과 두 번째는 상태만 돌려준다');
select pg_temp.eq(app_pack_settle((select (j->>'id')::uuid from r where k = 'a1')), 'already', 'A settle 다시 부르면 already');
select pg_temp.eq(pg_temp.notice(:'a', (select (j->>'id')::uuid from r where k = 'a1'), 21780, 'MA1'), 'duplicate', 'A 같은 mul_no 통보는 duplicate(결과가 먼저)');
select pg_temp.eq(pg_temp.bal(:'a'), 500000::bigint, 'A 통보 뒤에도 크레딧 그대로');
select pg_temp.eq(pg_temp.notice(:'a', (select (j->>'id')::uuid from r where k = 'a1'), 27999, 'MA1x'), 'failed', 'A 금액이 다른 통보는 failed');

-- A: 쓰는 중 더하기 1-16(form 14,900: 31일 중 16일 = 7,690 + VAT 769 = 8,459, 크레딧 400000 x 16/31 = 206452)
insert into r select 'a2', app_pack_charge_begin(:'a', array['form'], 8459, '2027-01-16 09:00+09');
select pg_temp.eq((select j->>'supply' from r where k = 'a2'), '7690', 'A 더하기 공급가');
select pg_temp.eq((select j->>'credits' from r where k = 'a2'), '206452', 'A 더하기 크레딧');
select pg_temp.eq(app_pack_charge_begin(:'a', array['form'], null, '2027-01-16 09:05+09'), null::jsonb, 'A 같은 팩 더하기 두 번 누르기는 막힌다');
-- 같은 날 다른 팩을 더하면 회차가 달라 막히지 않는다
insert into r select 'a3', app_pack_charge_begin(:'a', array['send'], null, '2027-01-16 09:10+09');
select pg_temp.eq((select j->>'id' from r where k = 'a3') is not null, true, 'A 같은 날 두 번째 더하기는 막히지 않는다');
select pg_temp.eq((select count(*) from payments where workspace_id = :'a' and status = 'requested'), 2::bigint, 'A 진행 중 결제 두 건');
-- a2: 통보가 먼저, 결과가 나중
select pg_temp.eq(pg_temp.notice(:'a', (select (j->>'id')::uuid from r where k = 'a2'), 8459, 'MA2'), 'processed', 'A2 통보 먼저 processed');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'a2'), 'paid', 'MA2'), 'paid', 'A2 결과가 나중에 와도 상태만');
select pg_temp.eq(pg_temp.notice(:'a', (select (j->>'id')::uuid from r where k = 'a2'), 8459, 'MA2'), 'duplicate', 'A2 통보 반복은 duplicate');
select pg_temp.eq(pg_temp.bal(:'a'), 706452::bigint, 'A 크레딧 500000 + 206452');
-- a3: 결과가 먼저(mul_no 없음), 통보가 나중
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'a3'), 'paid', null), 'paid', 'A3 결과 먼저');
select pg_temp.eq(pg_temp.notice(:'a', (select (j->>'id')::uuid from r where k = 'a3'), (select (j->>'amount')::int from r where k = 'a3'), 'MA3'), 'processed', 'A3 통보가 나중에 와 mul_no 만 채운다');
select pg_temp.eq(pg_temp.notice(:'a', (select (j->>'id')::uuid from r where k = 'a3'), (select (j->>'amount')::int from r where k = 'a3'), 'MA3'), 'duplicate', 'A3 통보 반복은 duplicate');
select pg_temp.eq(pg_temp.packs(:'a'), 'form,link,send,term', 'A 팩 네 개');
select pg_temp.eq(pg_temp.bal(:'a'), 706452::bigint + (select (j->>'credits')::bigint from r where k = 'a3'), 'A 크레딧 두 번째 더하기 포함 한 번씩만');
select pg_temp.eq((select count(*) from credit_buckets where workspace_id = :'a' and kind = 'grant' and payment_id is not null), 3::bigint, 'A 결제당 grant 묶음 하나');
select pg_temp.eq((select (pack_renews_at at time zone 'Asia/Seoul')::date::text from workspaces where id = :'a'), '2027-02-01', 'A 더하기는 결제일을 바꾸지 않는다');

-- B: 1-1 시작(form 16,390), 1-16 에 term 더하기 = 9,900 x 16/31 = 5,110 + VAT 511 = 5,621, 크레딧 250000 x 16/31 = 129032
insert into r select 'b1', app_pack_charge_begin(:'b', array['form'], 16390, '2027-01-01 10:00+09');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'b1'), 'paid', 'MB1'), 'paid', 'B 시작');
insert into r select 'b2', app_pack_charge_begin(:'b', array['term'], 5621, '2027-01-16 10:00+09');
select pg_temp.eq((select j->>'amount' from r where k = 'b2'), '5621', 'B 더하기 5,621원');
select pg_temp.eq((select j->>'supply' from r where k = 'b2'), '5110', 'B 더하기 공급가 5,110원');
select pg_temp.eq((select j->>'credits' from r where k = 'b2'), '129032', 'B 크레딧 250000 x 16/31');
-- 결제 실패면 아무것도 켜지 않고, 다시 시도할 수 있다
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'b2'), 'failed', null, 'declined'), 'failed', 'B 더하기 실패');
select pg_temp.eq(pg_temp.packs(:'b'), 'form', 'B 실패하면 켜지 않는다');
select pg_temp.eq(pg_temp.bal(:'b'), 400000::bigint, 'B 실패하면 지급하지 않는다');
select pg_temp.eq(app_pack_charge_begin(:'b', array['term'], 5621, '2027-01-16 10:30+09') is not null, true, 'B 실패 뒤 다시 시도 가능');
select pg_temp.eq(app_pack_charge_result((select id from payments where workspace_id = :'b' and status = 'requested'), 'unknown', null, 'timeout'), 'unknown', 'B 결과 모름');
select pg_temp.eq(app_pack_charge_begin(:'b', array['term'], null, '2027-01-16 10:40+09'), null::jsonb, 'B 결과 모름 회차는 다시 청구하지 않는다');

-- C: 최소 금액 미만 더하기. 1-1 시작(form), 1-31 에 link: 9,900 x 1/31 = 319 + VAT 32 = 351 < 1,000
insert into r select 'c1', app_pack_charge_begin(:'c', array['form'], null, '2027-01-01 10:00+09');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'c1'), 'paid', 'MC1'), 'paid', 'C 시작');
insert into r select 'c2', app_pack_charge_begin(:'c', array['link'], 351, '2027-01-31 10:00+09');
select pg_temp.eq((select j->>'activated' from r where k = 'c2'), 'true', 'C 최소 금액 미만은 결제 없이 켠다');
select pg_temp.eq(pg_temp.packs(:'c'), 'form,link', 'C 팩 켜짐');
select pg_temp.eq(pg_temp.bal(:'c'), 400000::bigint + 8065, 'C 크레딧 250000 x 1/31 = 8065 지급');
select pg_temp.eq((select count(*) from payments where workspace_id = :'c'), 1::bigint, 'C 결제 행은 시작 하나뿐');
select pg_temp.eq(app_pack_charge_begin(:'c', array['link'], null, '2027-01-31 10:05+09'), null::jsonb, 'C 두 번 누르기는 막힌다(이미 켜짐)');

-- D: 월말. 1-31 시작(term 9,900) -> 결제일 2-28
insert into r select 'd1', app_pack_charge_begin(:'d', array['term'], null, '2027-01-31 10:00+09');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'd1'), 'paid', 'MD1'), 'paid', 'D 시작');
select pg_temp.eq((select (pack_renews_at at time zone 'Asia/Seoul')::date::text || '/' || billing_anchor_day from workspaces where id = :'d'), '2027-02-28/31', 'D 결제일 2-28, 기준일 31');
-- 2-15 에 form: 주기 1-31..2-27 = 28일, 남은 13일. 14,900 x 13/28 = 6,918 + VAT 692 = 7,610. 크레딧 2월 28일 중 2-15..2-28 = 14일 = 200000
insert into r select 'd2', app_pack_charge_begin(:'d', array['form'], 7610, '2027-02-15 10:00+09');
select pg_temp.eq((select j->>'amount' from r where k = 'd2'), '7610', 'D 2월 더하기 금액');
select pg_temp.eq((select j->>'credits' from r where k = 'd2'), '200000', 'D 2월 더하기 크레딧');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'd2'), 'paid', 'MD2'), 'paid', 'D 2월 더하기 결제');
-- 결제일 3-31(기준 31): 주기 2-28..3-30 = 31일. 3-20 에 link: 9,900 x 11/31 = 3,513 + VAT 351 = 3,864, 크레딧 3월 20..31 = 12일 -> 96774
update workspaces set pack_renews_at = '2027-03-31 10:00+09' where id = :'d';
insert into r select 'd3', app_pack_charge_begin(:'d', array['link'], 3864, '2027-03-20 10:00+09');
select pg_temp.eq((select j->>'amount' from r where k = 'd3'), '3864', 'D 3월 더하기 금액');
select pg_temp.eq((select j->>'credits' from r where k = 'd3'), '96774', 'D 3월 더하기 크레딧');

-- 권한: Business 와 알 수 없는 팩은 거절
update workspaces set plan = 'business' where id = :'c';
select pg_temp.eq(app_pack_charge_begin(:'c', array['chat'], null, '2027-02-01 10:00+09'), null::jsonb, 'Business 는 개별팩 결제를 열지 않는다');
select pg_temp.eq(app_pack_charge_begin(:'b', array['nope'], null, '2027-02-01 10:00+09'), null::jsonb, '알 수 없는 팩은 거절');
rollback;
