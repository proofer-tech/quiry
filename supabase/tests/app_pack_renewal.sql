-- 개별팩 매달 결제, 유예, 빼기, Business+ 전환, 전액 취소 시험(티켓 5faaf51f). 저장소 루트에서: psql -v ON_ERROR_STOP=1 -f supabase/tests/app_pack_renewal.sql <로컬 DB>
-- 마이그레이션 두 개를 이 파일이 직접 적용하고 마지막에 rollback 한다. 순서가 바뀐 Business 두 경로 시험은 scripts/test-business-activate-race.sh.
begin;
\i supabase/migrations/20261225104000_app_pack_pay.sql
\i supabase/migrations/20261225110000_app_pack_renewal.sql
\i supabase/migrations/20261225112000_app_pack_notice_16_71.sql
create or replace function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL % (got %, want %)', msg, a, b; end if; raise notice 'ok %', msg; end $$;
create or replace function pg_temp.bal(p_ws uuid) returns bigint language sql as $$ select credit_balance from workspaces where id = p_ws $$;
create or replace function pg_temp.packs(p_ws uuid) returns text language sql as $$ select coalesce(string_agg(pack, ',' order by pack), '') from workspace_app_packs where workspace_id = p_ws $$;
create or replace function pg_temp.pnotice(p_ws uuid, p_pay uuid, p_price int, p_mul text) returns text language sql as $$
  select payapp_process(payapp_receive(jsonb_build_object('pay_state', '4', 'var1', p_ws || ':apppack:' || p_pay, 'price', p_price::text, 'mul_no', p_mul), true)) $$;
create or replace function pg_temp.cnotice(p_ws uuid, p_pay uuid, p_price int, p_orig text, p_mul text) returns text language sql as $$
  select payapp_process(payapp_receive(jsonb_build_object('pay_state', '9', 'var1', p_ws || ':apppack:' || p_pay, 'price', p_price::text, 'orig_price', p_price::text, 'orig_mul_no', p_orig, 'mul_no', p_mul), true)) $$;
-- 시작 -> 결제 완료. 결제 행 id 를 돌려준다.
create or replace function pg_temp.start_paid(p_ws uuid, p_packs text[], p_now timestamptz, p_mul text) returns uuid language plpgsql as $$
declare j jsonb;
begin
  j := app_pack_charge_begin(p_ws, p_packs, null, p_now);
  perform app_pack_charge_result((j->>'id')::uuid, 'paid', p_mul);
  return (j->>'id')::uuid;
end $$;
\set a '00000000-0000-0000-0000-00000000a501'
\set b '00000000-0000-0000-0000-00000000a502'
\set c '00000000-0000-0000-0000-00000000a503'
\set d '00000000-0000-0000-0000-00000000a504'
\set e '00000000-0000-0000-0000-00000000a505'
\set f '00000000-0000-0000-0000-00000000a506'
\set g '00000000-0000-0000-0000-00000000a507'
insert into workspaces (id, slug, name, plan) values (:'a', 'rn-a', 'a', 'free'), (:'b', 'rn-b', 'b', 'free'), (:'c', 'rn-c', 'c', 'free'), (:'d', 'rn-d', 'd', 'free'),
  (:'e', 'rn-e', 'e', 'free'), (:'f', 'rn-f', 'f', 'free'), (:'g', 'rn-g', 'g', 'free');
insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) select id, 'x', 'b' from workspaces where id in (:'a', :'b', :'c', :'d', :'e', :'f');
update workspaces set credit_balance = 0 where id in (:'a', :'b', :'c', :'d', :'e', :'f', :'g');
create temp table r (k text primary key, j jsonb);

-- A: 1월 31일 결제일. term + link 시작 -> 2월 28일 매달 결제 -> 3월 31일
select pg_temp.start_paid(:'a', array['term', 'link'], '2027-01-31 10:00+09', 'MA1');
select pg_temp.eq((select (pack_renews_at at time zone 'Asia/Seoul')::date::text from workspaces where id = :'a'), '2027-02-28', 'A 첫 결제 뒤 다음 결제일 2-28');
select pg_temp.eq(pg_temp.bal(:'a'), 500000::bigint, 'A 첫 시작 크레딧');
select pg_temp.eq((select count(*) from app_pack_charge_due('2027-02-27 12:00+09') where workspace_id = :'a'), 0::bigint, 'A 결제일 전에는 대상 아님');
select pg_temp.eq((select cycle from app_pack_charge_due('2027-02-28 10:00+09') where workspace_id = :'a'), 'packrenew:2027-02-28', 'A 결제일에 대상, 회차 값');
insert into r select 'a2', app_pack_renew_begin(:'a', 'packrenew:2027-02-28', 21780, '2027-02-28 10:00+09');
select pg_temp.eq((select j->>'amount' from r where k = 'a2'), '21780', 'A 매달 결제는 팩 월 요금 합 + VAT 한 번');
select pg_temp.eq(app_pack_renew_begin(:'a', 'packrenew:2027-02-28', 21780, '2027-02-28 10:01+09'), null::jsonb, 'A 같은 회차 두 번 누르기는 막힌다');
select pg_temp.eq((select count(*) from app_pack_charge_due('2027-02-28 11:00+09') where workspace_id = :'a'), 0::bigint, 'A 진행 중 회차는 대상 아님');
select pg_temp.eq(app_pack_renew_begin(:'a', 'packrenew:2027-02-27', null, '2027-02-28 10:00+09'), null::jsonb, 'A 회차가 결제일과 다르면 청구하지 않는다');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'a2'), 'paid', 'MA2'), 'paid', 'A 매달 결제 paid');
select pg_temp.eq((select (pack_renews_at at time zone 'Asia/Seoul')::date::text from workspaces where id = :'a'), '2027-03-31', 'A 다음 결제일 3-31(결제일 31 유지)');
select pg_temp.eq(pg_temp.bal(:'a'), 500000::bigint, 'A 매달 결제는 크레딧을 더하지 않는다');
select pg_temp.eq(pg_temp.pnotice(:'a', (select (j->>'id')::uuid from r where k = 'a2'), 21780, 'MA2'), 'duplicate', 'A 매달 결제 같은 통보는 duplicate');
select pg_temp.eq((select (pack_renews_at at time zone 'Asia/Seoul')::date::text from workspaces where id = :'a'), '2027-03-31', 'A 통보 뒤에도 결제일 그대로(한 번만 갱신)');

-- B: 빼기 예약. term + link 시작, link 빼기 예약 -> 되돌리기 -> 다시 예약 -> 결제일에 term 만 결제
select pg_temp.start_paid(:'b', array['term', 'link'], '2027-01-10 10:00+09', 'MB1');
select pg_temp.eq(app_pack_remove_schedule(:'b', array['link'], null), 'scheduled', 'B link 빼기 예약');
select pg_temp.eq(pg_temp.packs(:'b'), 'link,term', 'B 예약만으로는 아직 켜져 있다');
select pg_temp.eq(app_pack_remove_undo(:'b', array['link'], null), 'undone', 'B 되돌리기');
select pg_temp.eq((select count(*) from workspace_app_packs where workspace_id = :'b' and remove_at is not null), 0::bigint, 'B 되돌리면 예약이 없다');
select pg_temp.eq(app_pack_remove_undo(:'b', array['link'], null), 'none', 'B 예약 없는 되돌리기는 none');
select pg_temp.eq(app_pack_remove_schedule(:'b', array['link'], null), 'scheduled', 'B 다시 예약');
update workspaces set pack_renews_at = now() - interval '1 hour' where id = :'b';
update workspace_app_packs set remove_at = now() - interval '1 hour' where workspace_id = :'b' and remove_at is not null;
select pg_temp.eq(app_pack_remove_undo(:'b', array['link'], null), 'none', 'B 결제일이 지난 뒤에는 되돌릴 수 없다');
select pg_temp.eq((select count(*) from app_pack_charge_due(now()) where workspace_id = :'b'), 1::bigint, 'B 결제일 대상');
select pg_temp.eq(pg_temp.packs(:'b'), 'term', 'B 결제일에 link 가 빠진다');
insert into r select 'b2', app_pack_renew_begin(:'b', (select cycle from app_pack_charge_due(now()) where workspace_id = :'b'), 10890, now());
select pg_temp.eq((select j->>'amount' from r where k = 'b2'), '10890', 'B 남은 팩 term 9,900 + VAT 990 만 결제');
select pg_temp.eq(pg_temp.bal(:'b'), 500000::bigint, 'B 이미 낸 요금과 크레딧은 그대로(돌려주지 않는다)');

-- C: 모두 빼면 그날 Free
select pg_temp.start_paid(:'c', array['term'], '2027-01-10 10:00+09', 'MC1');
select pg_temp.eq(app_pack_remove_schedule(:'c', array['term'], null), 'scheduled', 'C 모두 빼기 예약');
update workspaces set pack_renews_at = now() - interval '1 hour' where id = :'c';
update workspace_app_packs set remove_at = now() - interval '1 hour' where workspace_id = :'c';
select pg_temp.eq((select count(*) from app_pack_charge_due(now()) where workspace_id = :'c'), 0::bigint, 'C 결제 대상이 아니다');
select pg_temp.eq(pg_temp.packs(:'c'), '', 'C 팩이 모두 꺼졌다');
select pg_temp.eq((select pack_renews_at from workspaces where id = :'c'), null::timestamptz, 'C 결제일이 사라져 Free');
select pg_temp.eq((select count(*) from payments where workspace_id = :'c' and pack_mode = 'renew'), 0::bigint, 'C 매달 결제 행이 없다');
select pg_temp.eq(app_pack_charge_begin(:'c', array['term'], null, now()) is not null, true, 'C 다시 첫 시작할 수 있다');

-- D: 매달 결제 실패 -> 유예 -> 재시도 간격 -> 유예 끝 Free
select pg_temp.start_paid(:'d', array['term', 'link'], '2027-01-10 10:00+09', 'MD1');
update workspaces set pack_renews_at = now() - interval '1 hour' where id = :'d';
insert into r select 'd2', app_pack_renew_begin(:'d', (select cycle from app_pack_charge_due(now()) where workspace_id = :'d'), null, now());
-- 통보 16(요청취소)과 71(부분취소)은 매달 결제 실패가 아니다: 유예를 시작하지 않고 16 은 결제 행도 그대로다
select pg_temp.eq(payapp_process(payapp_receive(jsonb_build_object('pay_state', '16', 'var1', :'d' || ':apppack:' || (select (j->>'id') from r where k = 'd2'), 'price', '21780', 'mul_no', 'MD16'), true)), 'ignored', 'D 통보 16 은 ignored');
select pg_temp.eq((select pack_grace_until is null from workspaces where id = :'d'), true, 'D 통보 16 은 유예를 시작하지 않는다');
select pg_temp.eq((select status from payments where id = (select (j->>'id')::uuid from r where k = 'd2')), 'requested', 'D 통보 16 은 결제 행 상태를 바꾸지 않는다');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'd2'), 'failed', null, 'card'), 'failed', 'D 매달 결제 실패');
select pg_temp.eq((select pack_grace_until is not null from workspaces where id = :'d'), true, 'D 7일 유예 시작');
select pg_temp.eq((select round(extract(epoch from pack_grace_until - now()) / 86400)::int from workspaces where id = :'d'), 7, 'D 유예는 7일');
select pg_temp.eq(pg_temp.packs(:'d'), 'link,term', 'D 유예 중에는 팩이 켜져 있다');
select pg_temp.eq((select attempt from app_pack_charge_due(now()) where workspace_id = :'d'), null::int, 'D 실패 직후에는 재시도 대상 아님');
select pg_temp.eq((select attempt from app_pack_charge_due(now() + interval '1 day 1 minute') where workspace_id = :'d'), 2, 'D 1일 뒤 2번째 시도');
insert into r select 'd3', app_pack_renew_begin(:'d', (select cycle from app_pack_charge_due(now() + interval '1 day 1 minute') where workspace_id = :'d'), null, now() + interval '1 day 1 minute');
select app_pack_charge_result((select (j->>'id')::uuid from r where k = 'd3'), 'failed');
select pg_temp.eq((select attempt from app_pack_charge_due(now() + interval '2 day') where workspace_id = :'d'), null::int, 'D 2번째 실패 뒤 2일째는 대상 아님');
select pg_temp.eq((select attempt from app_pack_charge_due(now() + interval '3 day 1 minute') where workspace_id = :'d'), 3, 'D 3일 뒤 3번째 시도');
select pg_temp.eq(app_pack_billing_expire(now() + interval '6 day'), 0, 'D 유예 안에서는 내리지 않는다');
select pg_temp.eq(app_pack_billing_expire(now() + interval '7 day 1 minute'), 1, 'D 유예가 끝나면 내린다');
select pg_temp.eq(pg_temp.packs(:'d'), '', 'D 팩이 모두 꺼졌다');
select pg_temp.eq((select pack_renews_at is null and pack_grace_until is null from workspaces where id = :'d'), true, 'D Free 로 내려 결제 끝');
select pg_temp.eq(payapp_process(payapp_receive(jsonb_build_object('pay_state', '71', 'var1', :'d' || ':apppack:' || (select (j->>'id') from r where k = 'd2'), 'price', '1000', 'orig_price', '21780', 'orig_mul_no', 'MD1', 'mul_no', 'MD71'), true)), 'processed', 'D 통보 71 은 부분취소로 처리');
select pg_temp.eq((select pack_grace_until is null from workspaces where id = :'d'), true, 'D 통보 71 은 유예를 시작하지 않는다(Free 로 내린 뒤)');
-- E: 재시도가 성공하면 유예가 풀리고 결제일이 갱신된다
select pg_temp.start_paid(:'e', array['term'], '2027-01-10 10:00+09', 'ME1');
update workspaces set pack_renews_at = now() - interval '1 hour' where id = :'e';
insert into r select 'e2', app_pack_renew_begin(:'e', (select cycle from app_pack_charge_due(now()) where workspace_id = :'e'), null, now());
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'e2'), 'failed'), 'failed', 'E 첫 시도 실패');
insert into r select 'e3', app_pack_renew_begin(:'e', (select cycle from app_pack_charge_due(now() + interval '1 day 1 minute') where workspace_id = :'e'), null, now() + interval '1 day 1 minute');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'e3'), 'paid', 'ME3'), 'paid', 'E 재시도 성공');
select pg_temp.eq((select pack_grace_until from workspaces where id = :'e'), null::timestamptz, 'E 유예가 풀린다');
select pg_temp.eq((select pack_renews_at > now() from workspaces where id = :'e'), true, 'E 결제일이 다음 달로 간다');
-- 첫 결제와 더하기 결제 실패는 아무것도 켜지 않는다
insert into r select 'e4', app_pack_charge_begin(:'f', array['form'], null, '2027-01-10 10:00+09');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'e4'), 'failed'), 'failed', 'F 첫 결제 실패');
select pg_temp.eq(pg_temp.packs(:'f') || '/' || (select (pack_renews_at is null and pack_grace_until is null)::text from workspaces where id = :'f'), '/true', 'F 아무것도 켜지 않고 유예도 없다');
select pg_temp.start_paid(:'f', array['form'], '2027-01-10 10:00+09', 'MF1');
insert into r select 'f2', app_pack_charge_begin(:'f', array['chat'], null, '2027-01-20 10:00+09');
select pg_temp.eq(app_pack_charge_result((select (j->>'id')::uuid from r where k = 'f2'), 'failed'), 'failed', 'F 더하기 결제 실패');
select pg_temp.eq(pg_temp.packs(:'f') || '/' || (select (pack_grace_until is null)::text from workspaces where id = :'f'), 'form/true', 'F 더하기 실패는 팩도 유예도 없다');

-- G: 운영자 수동 팩(결제 행 없음)은 청구하지 않고 그대로 둔다
insert into workspace_app_packs (workspace_id, pack) values (:'g', 'chat');
insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values (:'g', 'x', 'b');
select pg_temp.eq((select count(*) from app_pack_charge_due(now() + interval '400 day') where workspace_id = :'g'), 0::bigint, 'G 청구 대상 아님');
select pg_temp.eq(app_pack_billing_expire(now() + interval '400 day') + app_pack_remove_expire(now() + interval '400 day'), 0, 'G 유예와 빼기 정리도 건드리지 않는다');
select pg_temp.eq(app_pack_renew_begin(:'g', 'packrenew:2027-01-01', null, now()), null::jsonb, 'G 매달 결제 행도 만들지 않는다');
select pg_temp.eq(pg_temp.packs(:'g'), 'chat', 'G 팩 그대로');

-- H: 전액 취소. term + link 시작(크레딧 500000) 후 20만 쓰고 취소 -> 남은 30만만 거두고 팩 끔, 충전 크레딧은 그대로
\set h '00000000-0000-0000-0000-00000000a508'
insert into workspaces (id, slug, name, plan) values (:'h', 'rn-h', 'h', 'free');
update workspaces set credit_balance = 0 where id = :'h';
insert into r select 'h1', app_pack_charge_begin(:'h', array['term', 'link'], null, '2027-01-10 10:00+09');
select app_pack_charge_result((select (j->>'id')::uuid from r where k = 'h1'), 'paid', 'MH1');
insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at) values (:'h', 'pack', 100000, 100000, now() + interval '1 year');
update workspaces set credit_balance = credit_balance + 100000 where id = :'h';
update credit_buckets set remaining = remaining - 200000 where workspace_id = :'h' and kind = 'grant';
update workspaces set credit_balance = credit_balance - 200000 where id = :'h';
select pg_temp.eq(pg_temp.bal(:'h'), 400000::bigint, 'H 취소 전 잔액(남은 30만 + 충전 10만)');
select pg_temp.eq(pg_temp.cnotice(:'h', (select (j->>'id')::uuid from r where k = 'h1'), 21780, 'MH1', 'MHC1'), 'processed', 'H 전액 취소 통보');
select pg_temp.eq(pg_temp.packs(:'h'), '', 'H 그 결제로 켠 팩이 꺼졌다');
select pg_temp.eq(pg_temp.bal(:'h'), 100000::bigint, 'H 남은 30만만 거두고 충전 크레딧은 그대로');
select pg_temp.eq((select status from payments where id = (select (j->>'id')::uuid from r where k = 'h1')), 'cancelled', 'H 결제 상태 cancelled');
select pg_temp.eq((select pack_renews_at is null from workspaces where id = :'h'), true, 'H 켠 팩이 없으니 결제일도 없다');
select pg_temp.eq(pg_temp.cnotice(:'h', (select (j->>'id')::uuid from r where k = 'h1'), 21780, 'MH1', 'MHC1'), 'duplicate', 'H 같은 취소 통보는 duplicate');
select pg_temp.eq(pg_temp.bal(:'h'), 100000::bigint, 'H 중복 통보에서 두 번 거두지 않는다');
-- 잔액이 모자라도 음수가 되지 않는다(전부 쓴 뒤 취소)
\set i '00000000-0000-0000-0000-00000000a509'
insert into workspaces (id, slug, name, plan) values (:'i', 'rn-i', 'i', 'free');
update workspaces set credit_balance = 0 where id = :'i';
insert into r select 'i1', app_pack_charge_begin(:'i', array['term'], null, '2027-01-10 10:00+09');
select app_pack_charge_result((select (j->>'id')::uuid from r where k = 'i1'), 'paid', 'MI1');
update credit_buckets set remaining = 0 where workspace_id = :'i' and kind = 'grant';
update workspaces set credit_balance = 0 where id = :'i';
select pg_temp.cnotice(:'i', (select (j->>'id')::uuid from r where k = 'i1'), 10890, 'MI1', 'MIC1');
select pg_temp.eq(pg_temp.bal(:'i'), 0::bigint, 'I 다 쓴 뒤 취소해도 잔액은 음수가 되지 않는다');

-- J: Business+ 전환. term + link 쓰는 중(잔액 500000) -> 42,900원 -> 남은 + 100만, 개별팩 결제 끝
\set j '00000000-0000-0000-0000-00000000a50a'
insert into workspaces (id, slug, name, plan) values (:'j', 'rn-j', 'j', 'free');
update workspaces set credit_balance = 0 where id = :'j';
insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values (:'j', 'x', 'b');
select pg_temp.start_paid(:'j', array['term', 'link'], '2027-01-10 10:00+09', 'MJ1');
select app_pack_remove_schedule(:'j', array['link'], null);
insert into r select 'j2', business_charge_begin(:'j', 'init:2027-01-12', 42900);
select pg_temp.eq((select j->>'amount' from r where k = 'j2'), '42900', 'J 전환은 42,900원 전액');
select pg_temp.eq(business_charge_result((select (j->>'id')::uuid from r where k = 'j2'), 'paid', 'MJ2'), 'paid', 'J 전환 결제 paid');
select pg_temp.eq((select plan from workspaces where id = :'j'), 'business', 'J 바로 Business');
select pg_temp.eq(pg_temp.bal(:'j'), 500000 + 1000000::bigint, 'J 남은 크레딧 + 100만');
select pg_temp.eq(pg_temp.packs(:'j'), '', 'J 개별팩이 정리된다');
select pg_temp.eq((select pack_renews_at is null and pack_grace_until is null from workspaces where id = :'j'), true, 'J 개별팩 결제 끝');
select pg_temp.eq((select count(*) from app_pack_charge_due(now() + interval '400 day') where workspace_id = :'j'), 0::bigint, 'J 개별팩 매달 결제 대상 아님');
select pg_temp.eq(business_charge_result((select (j->>'id')::uuid from r where k = 'j2'), 'paid', 'MJ2'), 'paid', 'J 결과를 다시 불러도 상태만 돌려준다');
select pg_temp.eq(pg_temp.bal(:'j'), 1500000::bigint, 'J 두 번 불러도 100만은 한 번');
-- 같은 mul_no 통보가 뒤늦게 와도(billPay 결과가 먼저) 더하지 않는다
select pg_temp.eq(payapp_process(payapp_receive(jsonb_build_object('pay_state', '4', 'var1', :'j' || ':business', 'price', '42900', 'mul_no', 'MJ2'), true)), 'duplicate', 'J 통보는 duplicate');
select pg_temp.eq(pg_temp.bal(:'j'), 1500000::bigint, 'J 통보가 와도 그대로');
-- 갱신 결제에서는 더하지 않는다(이미 Business)
insert into r select 'j3', business_charge_begin(:'j', '2027-02-12', 42900);
select business_charge_result((select (j->>'id')::uuid from r where k = 'j3'), 'paid', 'MJ3');
select pg_temp.eq(pg_temp.bal(:'j'), 1500000::bigint, 'J 갱신 결제는 크레딧을 더하지 않는다');

-- K: Free 에서 시작(개별팩 없음), 이번 달 base 묶음이 없을 때(1일 월 지급 전)와 있을 때
\set k '00000000-0000-0000-0000-00000000a50b'
\set l '00000000-0000-0000-0000-00000000a50c'
insert into workspaces (id, slug, name, plan) values (:'k', 'rn-k', 'k', 'free'), (:'l', 'rn-l', 'l', 'free');
update workspaces set credit_balance = 0 where id in (:'k', :'l');
delete from credit_buckets where workspace_id in (:'k', :'l');
insert into r select 'k1', business_charge_begin(:'k', 'init:2027-01-12', 42900);
select business_charge_result((select (j->>'id')::uuid from r where k = 'k1'), 'paid', 'MK1');
select pg_temp.eq(pg_temp.bal(:'k'), 1000000::bigint, 'K 크레딧이 없던 Free 에서 시작하면 100만');
select pg_temp.eq((select count(*) from credit_buckets where workspace_id = :'k' and kind = 'base'), 1::bigint, 'K base 묶음 하나');
select credit_monthly(now(), true);
select pg_temp.eq(pg_temp.bal(:'k'), 1000000::bigint, 'K 1일 월 지급과 겹쳐 두 번 주지 않는다');
delete from credit_ledger where workspace_id = :'l';
delete from credit_buckets where workspace_id = :'l';
insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at, period) values (:'l', 'base', 100000, 100000, now() + interval '10 day', to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'));
update workspaces set credit_balance = 100000 where id = :'l';
insert into r select 'l1', business_charge_begin(:'l', 'init:2027-01-12', 42900);
select business_charge_result((select (j->>'id')::uuid from r where k = 'l1'), 'paid', 'ML1');
select pg_temp.eq(pg_temp.bal(:'l'), 1100000::bigint, 'L 남은 10만 + 100만');
-- 통보가 먼저 오는 경로
\set m '00000000-0000-0000-0000-00000000a50d'
insert into workspaces (id, slug, name, plan) values (:'m', 'rn-m', 'm', 'free');
update workspaces set credit_balance = 0 where id = :'m';
insert into r select 'm1', business_charge_begin(:'m', 'init:2027-01-12', 42900);
select pg_temp.eq(payapp_process(payapp_receive(jsonb_build_object('pay_state', '4', 'var1', :'m' || ':business', 'price', '42900', 'mul_no', 'MM1'), true)), 'processed', 'M 통보 먼저 처리');
select pg_temp.eq(business_charge_result((select (j->>'id')::uuid from r where k = 'm1'), 'paid', 'MM1'), 'merged', 'M 결과는 merged');
select pg_temp.eq(pg_temp.bal(:'m'), 1000000::bigint, 'M 통보 먼저여도 100만은 한 번');
-- 전환 결제 전액 취소: 그 결제로 준 100만 중 남은 만큼만 거두고 Free
select pg_temp.eq(payapp_process(payapp_receive(jsonb_build_object('pay_state', '9', 'var1', :'m' || ':business', 'price', '42900', 'orig_price', '42900', 'orig_mul_no', 'MM1', 'mul_no', 'MMC1'), true)), 'processed', 'M 전환 결제 전액 취소');
select pg_temp.eq(pg_temp.bal(:'m'), 0::bigint, 'M 취소로 그 결제의 크레딧을 거둔다');
select pg_temp.eq((select plan from workspaces where id = :'m'), 'free', 'M 취소하면 Free');

-- N: 더하기 뒤 매달 결제가 합산한다. A 는 3-31 결제일이고 chat 을 더하면 다음 결제부터 term + link + chat
insert into r select 'n1', app_pack_charge_begin(:'a', array['chat'], null, '2027-03-01 10:00+09');
select app_pack_charge_result((select (j->>'id')::uuid from r where k = 'n1'), 'paid', 'MA3');
update workspaces set pack_renews_at = now() - interval '1 hour' where id = :'a';
select pg_temp.eq((select (app_pack_renew_begin(:'a', (select cycle from app_pack_charge_due(now()) where workspace_id = :'a'), null, now()))->>'amount'), '43670', 'N 더한 팩이 다음 결제일부터 합산(39,700 + VAT 3,970)');
rollback;
