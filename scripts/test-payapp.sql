-- PayApp 통보 처리 시험(20261222080000). 실행: sh scripts/test-payapp.sh
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), deleted_at timestamptz);
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select 1000000::bigint $$;
create table unlock_calls (ws uuid, at timestamptz default clock_timestamp());
create function credits_unlock(p_ws uuid, p_limit int default 1000) returns int language plpgsql as $$ begin insert into unlock_calls (ws) values (p_ws); return 0; end $$;
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222080000_payments.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare w uuid; n bigint; r text; raw jsonb;
begin
  insert into workspaces default values returning id into w;
  raw := jsonb_build_object('pay_state', '4', 'mul_no', '1001', 'price', '22000', 'var1', w || ':pack');
  -- 검증 실패 통보는 저장되지만 지급하지 않는다
  n := payapp_receive(raw, false);
  perform pass((select count(*) from payapp_notices) = 1, '원문이 먼저 저장된다');
  perform pass(payapp_process(n) = 'failed' and (select count(*) from payments) = 0, '검증 안 된 통보는 지급하지 않는다');
  -- 정상 통보
  n := payapp_receive(raw, true);
  r := payapp_process(n);
  perform pass(r = 'processed', '정상 통보는 처리된다');
  perform pass((select remaining from credit_buckets where workspace_id = w and kind = 'pack') = 500000, 'pack 묶음 50만 지급');
  perform pass((select expires_at from credit_buckets where workspace_id = w) > now() + interval '364 days', '유효기간 1년');
  perform pass((select credit_balance from workspaces where id = w) = 500000, '잔액 캐시 갱신');
  perform pass((select count(*) from credit_ledger where workspace_id = w and reason = 'grant' and delta = 500000) = 1, '원장 grant 한 줄');
  perform pass((select count(*) from unlock_calls where ws = w) = 1, 'credits_unlock 호출');
  perform pass((select vat from payments where provider_ref = '1001') = 2000, 'VAT 분리');
  -- 같은 mul_no
  n := payapp_receive(raw, true);
  perform pass(payapp_process(n) = 'duplicate' and (select count(*) from credit_buckets where workspace_id = w) = 1, '같은 mul_no 는 한 번만 지급');
  perform pass(payapp_process(n) = 'duplicate', '처리한 통보를 다시 처리해도 같은 결과');
  -- 알 수 없는 금액이면 실패하고 아무것도 남지 않는다
  n := payapp_receive(raw || '{"mul_no":"1002","price":"123"}', true);
  r := payapp_process(n);
  perform pass(r = 'failed' and (select count(*) from payments) = 1 and (select state from payapp_notices where id = n) = 'failed', '모르는 금액은 failed, 지급 없음');
  -- 완료가 아닌 상태, business
  n := payapp_receive(raw || '{"mul_no":"1003","pay_state":"8"}', true);
  perform pass(payapp_process(n) = 'ignored', '결제 완료가 아닌 통보는 무시');
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','1004','price','9900','var1', w || ':business'), true);
  perform pass(payapp_process(n) = 'ignored' and (select count(*) from payments) = 1, 'business 는 이 단계에서 지급하지 않음');
  -- 환불 틀: 일부 썼으면 남은 몫만
  update credit_buckets set remaining = 400000 where workspace_id = w and kind = 'pack';
  update workspaces set credit_balance = 400000 where id = w;
  perform pass(payapp_refund((select id from payments where provider_ref = '1001')) = 17600, '안 쓴 몫(80%)만 환불 금액 17600원');
  perform pass((select credit_balance from workspaces where id = w) = 0, '환불 뒤 잔액 0');
  update payments set paid_at = now() - interval '8 days' where provider_ref = '1001';
  perform pass(payapp_refund((select id from payments where provider_ref = '1001')) = 0, '7일 지나면 0');
end $$;
