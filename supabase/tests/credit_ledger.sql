-- 크레딧 장부 시험. 로컬 DB 에 plans, plan_value, 20261222030000_credit_ledger.sql 을 적용한 뒤 psql -v ON_ERROR_STOP=1 -f 로 돌린다. 틀리면 예외로 멈춘다.
begin;
create or replace function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL % (got %, want %)', msg, a, b; end if; raise notice 'ok %', msg; end $$;
insert into workspaces (id, slug, name, plan) values ('00000000-0000-0000-0000-000000000001', 't9a-free', 'f', 'free'), ('00000000-0000-0000-0000-000000000002', 't9a-partner', 'p', 'partner');
-- 운영 데이터가 있어도 시험 워크스페이스만 지급과 소멸의 대상이 되게, 나머지는 이 트랜잭션 안에서만 삭제 상태로 둔다(마지막에 rollback)
update workspaces set deleted_at = now() where id not in ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
select pg_temp.eq((select count(*) from credit_rates), 10::bigint, '단가 10개');
select pg_temp.eq((select rate from credit_rates where meter = 'lms'), 2250, 'lms 2250');
-- 월 지급: 1일이 아니면 건너뛰고 force 면 한다. Partner 는 지급하지 않는다.
select pg_temp.eq((select granted from credit_monthly('2027-01-15 00:00+09')), 0, '1일 아니면 지급 없음');
select pg_temp.eq((select granted from credit_monthly('2027-01-01 00:00+09')), 1, '1일 지급 1건(Partner 제외)');
select pg_temp.eq((select granted from credit_monthly('2027-01-01 00:00+09')), 0, '월 지급 멱등');
select pg_temp.eq((select credit_balance from workspaces where id = '00000000-0000-0000-0000-000000000001'), 100000::bigint, 'Free 잔액 100000');
select pg_temp.eq((select credit_balance from workspaces where id = '00000000-0000-0000-0000-000000000002'), 0::bigint, 'Partner 잔액 0');
-- 차감 순서: base 먼저, 그다음 만료 빠른 pack
insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at) values
  ('00000000-0000-0000-0000-000000000001', 'pack', 500, 500, now() + interval '200 days'),
  ('00000000-0000-0000-0000-000000000001', 'pack', 500, 500, now() + interval '100 days');
update credit_buckets set expires_at = '2099-01-01' where workspace_id = '00000000-0000-0000-0000-000000000001' and kind = 'base';
update workspaces set credit_balance = credit_balance + 1000 where id = '00000000-0000-0000-0000-000000000001';
select pg_temp.eq(consume_credit('00000000-0000-0000-0000-000000000001', 'conversation', 2, 'conv', 'a'), 0::bigint, '차감 성공');
select pg_temp.eq((select remaining from credit_buckets where workspace_id = '00000000-0000-0000-0000-000000000001' and kind = 'base'), 100000 - 180::bigint, 'base 에서 먼저');
select pg_temp.eq((select sum(remaining)::bigint from credit_buckets where workspace_id = '00000000-0000-0000-0000-000000000001' and kind = 'pack'), 1000::bigint, 'pack 은 그대로');
-- 멱등
select pg_temp.eq(consume_credit('00000000-0000-0000-0000-000000000001', 'conversation', 2, 'conv', 'a'), 0::bigint, '같은 ref 재호출 0');
select pg_temp.eq((select count(*) from credit_ledger where workspace_id = '00000000-0000-0000-0000-000000000001' and reason = 'consume'), 1::bigint, '원장 한 줄');
-- base 를 비우고 pack 으로 넘어감(만료 빠른 것 먼저, 한 차감이 두 묶음에 걸침)
update credit_buckets set remaining = 100 where workspace_id = '00000000-0000-0000-0000-000000000001' and kind = 'base';
update workspaces set credit_balance = 100 + 1000 where id = '00000000-0000-0000-0000-000000000001';
select pg_temp.eq(consume_credit('00000000-0000-0000-0000-000000000001', 'sms', 1, 'sms', 'b'), 0::bigint, '900 차감 성공');
select pg_temp.eq((select remaining from credit_buckets where workspace_id = '00000000-0000-0000-0000-000000000001' and kind = 'base'), 0::bigint, 'base 소진');
select pg_temp.eq((select remaining from credit_buckets where workspace_id = '00000000-0000-0000-0000-000000000001' and kind = 'pack' and expires_at < now() + interval '150 days'), 0::bigint, '빠른 pack 먼저 소진');
select pg_temp.eq((select remaining from credit_buckets where workspace_id = '00000000-0000-0000-0000-000000000001' and kind = 'pack' and expires_at > now() + interval '150 days'), 200::bigint, '늦은 pack 에서 나머지(500-300)');
select pg_temp.eq((select credit_balance from workspaces where id = '00000000-0000-0000-0000-000000000001'), 200::bigint, '캐시 잔액');
-- 부족: 장부 그대로
select pg_temp.eq(consume_credit('00000000-0000-0000-0000-000000000001', 'lms', 1, 'lms', 'c'), 2050::bigint, '부족분 2050');
select pg_temp.eq((select count(*) from credit_ledger where ref_id = 'c'), 0::bigint, '부족이면 원장 없음');
select pg_temp.eq((select credit_balance from workspaces where id = '00000000-0000-0000-0000-000000000001'), 200::bigint, '부족이면 잔액 그대로');
-- 반환
select pg_temp.eq(credit_refund('00000000-0000-0000-0000-000000000001', 'sms', 'sms', 'b'), 900::bigint, '반환 900');
select pg_temp.eq(credit_refund('00000000-0000-0000-0000-000000000001', 'sms', 'sms', 'b'), 0::bigint, '반환 멱등');
select pg_temp.eq((select credit_balance from workspaces where id = '00000000-0000-0000-0000-000000000001'), 1100::bigint, '반환 뒤 잔액');
-- 단가 0 은 기록 없음
select pg_temp.eq(consume_credit('00000000-0000-0000-0000-000000000001', 'api', 5, 'api', 'd'), 0::bigint, 'api 0');
select pg_temp.eq((select count(*) from credit_ledger where ref_id = 'd'), 0::bigint, 'api 원장 없음');
-- Partner 무상한: 원장만 쌓고 잔액 0 인 채 항상 성공
select pg_temp.eq(consume_credit('00000000-0000-0000-0000-000000000002', 'lms', 100000, 'lms', 'p'), 0::bigint, 'Partner 무상한 성공');
select pg_temp.eq((select delta from credit_ledger where workspace_id = '00000000-0000-0000-0000-000000000002'), -225000000::bigint, 'Partner 원장 기록');
select pg_temp.eq((select count(*) from credit_buckets where workspace_id = '00000000-0000-0000-0000-000000000002'), 0::bigint, 'Partner 묶음 없음');
-- 소멸: 다음 달 1일 잡이 지난 base 를 소멸로 적고 새 base 를 지급
update credit_buckets set expires_at = '2027-02-01 00:00+09' where workspace_id = '00000000-0000-0000-0000-000000000001' and kind = 'base';
select pg_temp.eq((select granted from credit_monthly('2027-02-01 00:00+09')), 1, '2월 지급');
select pg_temp.eq((select count(*) from credit_ledger where workspace_id = '00000000-0000-0000-0000-000000000001' and reason = 'expire'), 1::bigint, '지난 base 소멸 기록');
select pg_temp.eq((select credit_balance from workspaces where id = '00000000-0000-0000-0000-000000000001'), (select sum(remaining)::bigint from credit_buckets where workspace_id = '00000000-0000-0000-0000-000000000001' and expires_at > now()), '캐시 = 유효 묶음 합');
rollback;
