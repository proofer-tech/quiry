-- Business 정기결제, 유예 강등, 자동 충전 시험(20261222090000). 실행: sh scripts/test-billing.sh
create role authenticated; create role anon; create role service_role;
create table plans (code text primary key, monthly_credits bigint, rank int);
insert into plans values ('free', 100000, 0), ('business', 1000000, 10);
create table workspaces (id uuid primary key default gen_random_uuid(), deleted_at timestamptz, plan text not null default 'free', plan_override jsonb);
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select p.monthly_credits from workspaces w join plans p on p.code = w.plan where w.id = ws $$;
create table unlock_calls (ws uuid); create table sync_calls (ws uuid, plan text); create table evs (ws uuid, type text, payload jsonb);
create function credits_unlock(p_ws uuid, p_limit int default 1000) returns int language plpgsql as $$ begin insert into unlock_calls values (p_ws); return 0; end $$;
create function emit_event(ws uuid, t text, a text, b uuid, c jsonb, d jsonb) returns void language sql as $$ insert into evs values (ws, t, d) $$;
-- 실제 migrations 의 workspaces_plan_unlock 트리거(연락처 잠금, 웹훅 plan_disabled_at 동기화)가 plan 변경에 걸린다. 여기서는 걸린 사실만 기록한다.
create function sync_trg() returns trigger language plpgsql as $$ begin insert into sync_calls values (new.id, new.plan); return null; end $$;
create trigger workspaces_plan_unlock after update of plan on workspaces for each row when (old.plan is distinct from new.plan) execute function sync_trg();
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222080000_payments.sql
\i supabase/migrations/20261222090000_business_billing.sql
create table workspace_billing_cards (workspace_id uuid primary key, enc_bill text not null, card_name text, card_mask text);
\i supabase/migrations/20261225030000_business_cancel.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare w uuid; n bigint; r text; rows int;
begin
  insert into workspaces default values returning id into w;
  perform credit_monthly(now(), true);
  perform pass((select credit_balance from workspaces where id = w) = 100000, 'free base 10만으로 시작');
  -- Business 결제 완료
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','b1','price','53900','var1', w || ':business'), true);
  perform pass(payapp_process(n) = 'processed', 'business 결제 통보 처리');
  perform pass((select plan from workspaces where id = w) = 'business' and (select billing_state from workspaces where id = w) = 'active', 'plan=business');
  perform pass((select credit_balance from workspaces where id = w) = 1000000 and (select count(*) from credit_buckets where workspace_id = w and kind = 'base') = 1, 'base 가 100만으로 채워지고 묶음은 하나');
  perform pass((select kind from payments where provider_ref = 'b1') = 'subscription', 'payments 에 subscription');
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','b1','price','53900','var1', w || ':business'), true);
  perform pass(payapp_process(n) = 'duplicate' and (select credit_balance from workspaces where id = w) = 1000000, '같은 mul_no 는 한 번만');
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','b2','price','1000','var1', w || ':business'), true);
  perform pass(payapp_process(n) = 'failed', '모르는 business 금액은 실패');
  -- 결제 실패: 7일 유예, 유예 중엔 강등 안 함
  n := payapp_receive(jsonb_build_object('pay_state','16','mul_no','b3','var1', w || ':business'), true);
  perform pass(payapp_process(n) = 'processed' and (select plan_grace_until from workspaces where id = w) > now() + interval '6 days 23 hours', '실패하면 7일 유예');
  rows := credit_billing_expire(now() + interval '6 days');
  perform pass(rows = 0 and (select plan from workspaces where id = w) = 'business', '유예 안에는 그대로');
  n := payapp_receive(jsonb_build_object('pay_state','16','mul_no','b4','var1', w || ':business'), true);
  perform payapp_process(n);
  perform pass((select count(*) from evs where type = 'workspace.billing_failed') = 1, '유예 중 재실패는 유예를 늘리지 않는다');
  delete from sync_calls;
  rows := credit_billing_expire(now() + interval '8 days');
  perform pass(rows = 1 and (select plan from workspaces where id = w) = 'free', '유예 뒤 free 로 강등');
  perform pass((select count(*) from sync_calls where ws = w and plan = 'free') = 1, '강등이 plan 변경 트리거(기존 Free 다운그레이드 경로)를 탄다');
  -- 유예 중 재결제는 유예를 푼다
  update workspaces set plan = 'business', plan_grace_until = now() + interval '3 days', billing_state = 'past_due' where id = w;
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','b5','price','53900','var1', w || ':business'), true);
  perform payapp_process(n);
  perform pass((select plan_grace_until from workspaces where id = w) is null and (select billing_state from workspaces where id = w) = 'active', '재결제하면 유예 해제');
  -- 자동 충전
  perform pass((select count(*) from credit_auto_charge_due()) = 0, '묶음을 고르지 않으면 대상 아님');
  update workspaces set auto_charge_pack = 'pack2' where id = w;
  perform pass((select count(*) from credit_auto_charge_due()) = 0, '잔액이 기준 위면 대상 아님');
  update credit_buckets set remaining = 50000 where workspace_id = w; update workspaces set credit_balance = 50000 where id = w;
  perform pass((select won from credit_auto_charge_due()) = 22000, '잔액 5% 면 고른 묶음(22000원) 대상');
  -- 자동 결제 요청과 통보 완료
  perform credit_auto_charge_record(w, 'pack2', 'a1');
  perform pass((select count(*) from credit_auto_charge_due()) = 0, '한 시간 안 요청이 있으면 다시 대상 아님');
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','a1','price','22000','var1', w || ':pack'), true);
  r := payapp_process(n);
  perform pass(r = 'processed' and (select status from payments where provider_ref = 'a1') = 'paid' and (select count(*) from payments where provider_ref = 'a1') = 1, '요청 행이 paid 로 바뀌고 한 줄');
  perform pass((select credit_balance from workspaces where id = w) = 550000, '자동 충전 50만 지급');
  -- 월 3회 상한
  update payments set created_at = now() - interval '2 hours', status = 'paid' where auto;
  insert into payments (workspace_id, kind, amount, status, provider_ref, auto) values (w, 'pack', 22000, 'paid', 'a2', true), (w, 'pack', 22000, 'paid', 'a3', true);
  update credit_buckets set remaining = 1000 where workspace_id = w and kind = 'base'; update credit_buckets set remaining = 0 where workspace_id = w and kind = 'pack';
  perform pass((select count(*) from credit_auto_charge_due()) = 0, '이번 달 3회를 채우면 멈춤');
  delete from payments where provider_ref in ('a2', 'a3');
  perform pass((select count(*) from credit_auto_charge_due()) = 1, '2회면 다시 대상');
  -- 급증: 24시간 소비가 평소의 3배 넘음
  insert into credit_ledger (workspace_id, delta, reason, created_at) values (w, -900000, 'consume', now() - interval '1 hour');
  select count(*) into rows from credit_auto_charge_due();
  perform pass(rows = 0 and (select auto_charge_paused_at from workspaces where id = w) is not null, '급증이면 자동 충전을 멈춘다');
  perform pass((select count(*) from evs where type = 'workspace.auto_charge_paused' and payload->>'console' = 'true') = 1, '소유자 콘솔 알림 이벤트');
  perform pass((select count(*) from credit_auto_charge_due()) = 0, '멈춘 뒤에는 대상 아님');
end $$;

-- 해지 예약과 취소, 해지일 강등, 카드 삭제(20261225030000)
do $$
declare w uuid; f uuid; o uuid := gen_random_uuid(); r text; renew timestamptz;
begin
  insert into workspaces (plan) values ('business') returning id into w;
  update workspaces set plan_renews_at = now() + interval '10 days', billing_state = 'active' where id = w;
  insert into workspaces default values returning id into f;
  perform pass(business_cancel_schedule(f, o) = 'not_business', 'free 는 해지 예약 못 한다');
  perform pass(business_cancel_schedule(w, o) = 'scheduled', '해지 예약');
  perform pass((select plan_cancel_at from workspaces where id = w) = (select plan_renews_at from workspaces where id = w), '해지일은 다음 결제일');
  perform pass((select count(*) from evs where ws = w and type = 'workspace.cancel_scheduled') = 1, '해지 예약 이벤트');
  perform pass(business_cancel_schedule(w, o) = 'already' and (select count(*) from evs where ws = w and type = 'workspace.cancel_scheduled') = 1, '두 번 예약해도 이벤트는 한 번');
  perform pass(business_cancel_expire(now() + interval '9 days') = 0 and (select plan from workspaces where id = w) = 'business', '해지일 전에는 Business 그대로');
  r := business_cancel_undo(w, o);
  perform pass(r = 'undone' and (select plan_cancel_at from workspaces where id = w) is null, '해지 취소로 되돌린다');
  perform pass((select count(*) from evs where ws = w and type = 'workspace.cancel_undone') = 1, '해지 취소 이벤트');
  perform pass(business_cancel_undo(w, o) = 'none', '예약 없이 취소하면 none');
  perform pass(business_cancel_expire(now() + interval '11 days') = 0, '취소한 뒤에는 해지일이 지나도 강등 안 함');
  perform business_cancel_schedule(w, o);
  r := business_cancel_expire(now() + interval '11 days');
  perform pass(r = '1' and (select plan from workspaces where id = w) = 'free', '해지일이 지나면 Free 로 내린다');
  perform pass((select plan_renews_at is null and plan_cancel_at is null and plan_grace_until is null from workspaces where id = w), '강등하면 결제일과 예약을 비운다');
  perform pass((select count(*) from sync_calls where ws = w and plan = 'free') = 1, '강등이 기존 잠금 트리거를 탄다');
  perform pass((select count(*) from evs where ws = w and type = 'workspace.plan_downgraded' and payload->>'reason' = 'cancelled') = 1, '강등 이벤트');
  -- 카드 삭제
  insert into workspace_billing_cards values (f, 'enc', 'KB', '****1234');
  r := billing_card_delete(f, o);
  perform pass(r = 'deleted' and not exists (select 1 from workspace_billing_cards where workspace_id = f), '카드 삭제');
  perform pass((select count(*) from evs where ws = f and type = 'billing.card_deleted' and payload->>'card_mask' = '****1234') = 1 and not exists (select 1 from evs where payload::text like '%enc%' and type = 'billing.card_deleted'), '카드 삭제 이벤트에는 가린 번호만');
  perform pass(billing_card_delete(f, o) = 'none', '카드가 없으면 none');
end $$;
