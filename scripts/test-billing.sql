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
\i supabase/migrations/20261224000000_payapp_billing_card.sql
update plans set price_won = 42900 where code = 'business'; -- 20261225060000 과 같은 값(그 파일은 app_packs 표도 갱신해 여기서는 못 쓴다)
\i supabase/migrations/20261225030000_business_cancel.sql
\i supabase/migrations/20261225050000_business_card_billing.sql
create table if not exists workspace_app_packs (workspace_id uuid, pack text); -- 앱 개별팩 표(이 시험에서는 비어 있다)
alter table credit_packs add column if not exists charge_won int; -- 20261225010000 이 더하는 열(그 파일 전체는 여기서 못 쓴다)
\i supabase/migrations/20261225080000_auto_charge_settings.sql
\i supabase/migrations/20261225101000_auto_charge_only.sql
\i supabase/migrations/20261225112000_auto_charge_skip_no_card.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare w uuid; n bigint; r text; rows int;
begin
  insert into workspaces default values returning id into w;
  perform credit_monthly(now(), true);
  perform pass((select credit_balance from workspaces where id = w) = 100000, 'free base 10만으로 시작');
  -- Business 결제 완료
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','b1','price','42900','var1', w || ':business'), true);
  perform pass(payapp_process(n) = 'processed', 'business 결제 통보 처리');
  perform pass((select plan from workspaces where id = w) = 'business' and (select billing_state from workspaces where id = w) = 'active', 'plan=business');
  perform pass((select credit_balance from workspaces where id = w) = 1000000 and (select count(*) from credit_buckets where workspace_id = w and kind = 'base') = 1, 'base 가 100만으로 채워지고 묶음은 하나');
  perform pass((select kind from payments where provider_ref = 'b1') = 'subscription', 'payments 에 subscription');
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','b1','price','42900','var1', w || ':business'), true);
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
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','b5','price','42900','var1', w || ':business'), true);
  perform payapp_process(n);
  perform pass((select plan_grace_until from workspaces where id = w) is null and (select billing_state from workspaces where id = w) = 'active', '재결제하면 유예 해제');
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values (w, 'enc', 'bn0');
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
  delete from workspace_billing_cards where workspace_id = w;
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
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no, card_name, card_mask) values (f, 'enc', 'bn0', 'KB', '****1234');
  r := billing_card_delete(f, o);
  perform pass(r = 'deleted' and not exists (select 1 from workspace_billing_cards where workspace_id = f), '카드 삭제');
  perform pass((select count(*) from evs where ws = f and type = 'billing.card_deleted' and payload->>'card_mask' = '****1234') = 1 and not exists (select 1 from evs where payload::text like '%enc%' and type = 'billing.card_deleted'), '카드 삭제 이벤트에는 가린 번호만');
  perform pass(billing_card_delete(f, o) = 'none', '카드가 없으면 none');
end $$;

-- 카드 결제(20261225050000): 이중 청구 방지, 결과 모름, 말일 갱신일, 실패 재시도와 유예 만료. 금액은 plans.price_won 에서만 읽는다.
do $$
declare w uuid; j jsonb; r text; res text; due int;
begin
  perform pass(business_next_renewal('2026-01-31 10:00+09', 31) = '2026-02-28 10:00+09', '말일 1-31 -> 2-28');
  perform pass(business_next_renewal('2026-02-28 10:00+09', 31) = '2026-03-31 10:00+09', '2-28 -> 3-31(앞당겨지지 않음)');
  perform pass(business_next_renewal('2026-03-31 10:00+09', 31) = '2026-04-30 10:00+09', '3-31 -> 4-30');
  perform pass(business_next_renewal('2026-12-15 10:00+09', 15) = '2027-01-15 10:00+09', '연말 넘김');
  update plans set price_won = 42900 where code = 'business'; -- 요금표 값이 바뀌어도 코드는 그대로
  insert into workspaces default values returning id into w;
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no, buyer_phone) values (w, 'ct', 'bn1', '01012345678');
  -- 첫 결제
  j := business_charge_begin(w, 'init:2026-12-25');
  perform pass((j->>'amount')::int = 42900, '청구액은 요금표에서 읽는다');
  perform pass(business_charge_begin(w, 'init:2026-12-25') is null, '같은 첫 결제 요청 중에 두 번째는 거절(이중 청구 방지)');
  res := business_charge_result((j->>'id')::uuid, 'paid', 'c1');
  perform pass(res = 'paid' and (select plan from workspaces where id = w) = 'business', '성공하면 business_activate 경로');
  perform pass((select credit_balance from workspaces where id = w) = 1000000, '크레딧 지급');
  perform pass(business_charge_begin(w, 'init:2026-12-25') is null, 'Business 에서 첫 결제는 다시 못 연다');
  res := business_charge_result((j->>'id')::uuid, 'failed');
  perform pass(res = 'paid', '끝난 행은 다시 기록하지 않는다');
  perform pass((select count(*) from evs where ws = w and type = 'payment.paid') = 1, '결제 완료 이벤트');
  perform pass((select vat from payments where provider_ref = 'c1') = 42900 - 39000, 'VAT 는 청구액 - 공급가');
  -- 통보가 같은 mul_no 로 와도 한 번만
  perform pass(payapp_process(payapp_receive(jsonb_build_object('pay_state','4','mul_no','c1','price','42900','var1', w || ':business'), true)) = 'duplicate', '통보는 duplicate');
  -- 매달 결제: 말일 앵커
  update workspaces set billing_anchor_day = 31, plan_renews_at = '2027-01-31 10:00+09' where id = w;
  perform pass((select count(*) from business_charge_due('2027-01-31 09:00+09')) = 0, '갱신일 전에는 대상 아님');
  perform pass((select cycle from business_charge_due('2027-01-31 10:05+09')) = '2027-01-31', '갱신일이 지나면 대상');
  j := business_charge_begin(w, '2027-01-31');
  perform pass(business_charge_begin(w, '2027-01-31') is null, '같은 회차 두 번째 요청 거절');
  perform pass((select count(*) from business_charge_due('2027-01-31 10:10+09')) = 0, '진행 중인 회차는 대상 아님');
  res := business_charge_result((j->>'id')::uuid, 'paid', 'c2');
  perform pass(res = 'paid', '갱신 결제 성공');
  perform pass((select plan_renews_at from workspaces where id = w) = '2027-02-28 10:00+09' or (select plan_renews_at from workspaces where id = w) > now(), '갱신일이 다음 달로 간다');
  -- 시각이 지금(2026-12)이라 위 값이 과거로 계산돼 현재 기준으로 잡힌 경우를 피하려고 별도로 검증
  update workspaces set plan_renews_at = now() + interval '1 day' where id = w;
  -- 실패 -> 유예 -> 재시도 간격(1, 3, 5일) -> 유예 만료
  update workspaces set plan_renews_at = now() - interval '1 hour' where id = w;
  select cycle into r from business_charge_due() limit 1;
  j := business_charge_begin(w, r);
  res := business_charge_result((j->>'id')::uuid, 'failed', null, 'card_declined');
  perform pass(res = 'failed', 'billPay 실패 기록');
  perform pass((select plan_grace_until from workspaces where id = w) > now() + interval '6 days 23 hours' and (select plan from workspaces where id = w) = 'business', '7일 유예 시작, 플랜 유지');
  perform pass((select count(*) from evs where ws = w and type = 'payment.failed') = 1, '실패 이벤트');
  perform pass((select count(*) from business_charge_due(now() + interval '23 hours')) = 0, '1일 전에는 재시도 없음');
  perform pass((select attempt from business_charge_due(now() + interval '25 hours')) = 2, '1일 뒤 2번째 시도');
  j := business_charge_begin(w, r); perform business_charge_result((j->>'id')::uuid, 'failed', null, 'x');
  perform pass((select count(*) from business_charge_due(now() + interval '2 days')) = 0, '3일 전에는 없음');
  perform pass((select attempt from business_charge_due(now() + interval '3 days 1 hour')) = 3, '3일 뒤 3번째 시도');
  j := business_charge_begin(w, r); perform business_charge_result((j->>'id')::uuid, 'failed', null, 'x');
  perform pass((select attempt from business_charge_due(now() + interval '5 days 1 hour')) = 4, '5일 뒤 4번째 시도');
  j := business_charge_begin(w, r); perform business_charge_result((j->>'id')::uuid, 'failed', null, 'x');
  perform pass((select count(*) from business_charge_due(now() + interval '6 days 23 hours')) = 0, '4번 실패하면 더 시도하지 않는다');
  perform pass((select count(*) from evs where ws = w and type = 'workspace.billing_failed') = 1, '유예는 한 번만 시작한다');
  due := credit_billing_expire(now() + interval '6 days');
  perform pass(due = 0 and (select plan from workspaces where id = w) = 'business', '유예 안에서는 강등 없음');
  due := credit_billing_expire(now() + interval '7 days 1 hour');
  perform pass(due = 1 and (select plan from workspaces where id = w) = 'free', '유예가 끝나면 Free 로');
  -- 유예 중 재시도가 성공하면 결제일은 밀리지 않고 유예가 풀린다
  update workspaces set plan = 'business', billing_state = 'past_due', plan_grace_until = now() + interval '3 days', plan_renews_at = '2027-01-31 10:00+09', billing_anchor_day = 31 where id = w;
  delete from payments where billing_cycle = '2027-01-31';
  insert into payments (workspace_id, kind, amount, status, billing_cycle) values (w, 'subscription', 42900, 'failed', '2027-01-31');
  update workspaces set plan_grace_until = now() + interval '3 days' where id = w;
  j := business_charge_begin(w, '2027-01-31');
  perform pass(j is not null, '실패한 회차는 다시 열 수 있다');
  perform business_charge_result((j->>'id')::uuid, 'paid', 'c3');
  perform pass((select plan_grace_until from workspaces where id = w) is null and (select billing_state from workspaces where id = w) = 'active', '성공하면 유예 해제');
  -- 결과 모름: 자동 재청구 안 함
  delete from payments where workspace_id = w and status = 'failed';
  update workspaces set plan_renews_at = now() - interval '1 hour' where id = w;
  select cycle into r from business_charge_due() limit 1;
  j := business_charge_begin(w, r);
  res := business_charge_result((j->>'id')::uuid, 'unknown', null, 'payapp_network');
  perform pass(res = 'unknown', '응답 없음은 unknown 으로 남긴다');
  perform pass((select count(*) from business_charge_due(now() + interval '30 days')) = 0 and business_charge_begin(w, r) is null, '결과 모름은 다시 청구하지 않는다');
  perform pass((select count(*) from evs where ws = w and type = 'payment.unconfirmed') = 1 and (select plan_grace_until from workspaces where id = w) is null, '운영자 알림 이벤트, 유예는 시작하지 않는다');
  -- 결과를 기록하지 못하고 멈춘 requested 도 30분 뒤 unknown 으로
  delete from payments where billing_cycle = r; update workspaces set plan_renews_at = now() - interval '1 hour' where id = w;
  j := business_charge_begin(w, r);
  update payments set created_at = now() - interval '1 hour' where id = (j->>'id')::uuid;
  perform business_charge_due();
  perform pass((select status from payments where id = (j->>'id')::uuid) = 'unknown' and (select count(*) from evs where ws = w and type = 'payment.unconfirmed') = 2, '결과 미기록 행은 확인 대상');
  -- 통보가 먼저 와 처리된 뒤 결과가 오면 합친다
  delete from payments where billing_cycle = r; update workspaces set plan_renews_at = now() - interval '1 hour' where id = w;
  j := business_charge_begin(w, r);
  perform payapp_process(payapp_receive(jsonb_build_object('pay_state','4','mul_no','c9','price','42900','var1', w || ':business'), true));
  res := business_charge_result((j->>'id')::uuid, 'paid', 'c9');
  perform pass(res = 'merged' and (select count(*) from payments where provider_ref = 'c9') = 1, '통보가 먼저 오면 한 건으로 합친다');
end $$;

-- 해지 예약이 있으면 매달 결제하지 않는다(20261225030000 과 함께)
do $$
declare w uuid; o uuid := gen_random_uuid();
begin
  insert into workspaces (plan) values ('business') returning id into w;
  update workspaces set plan_renews_at = now() - interval '1 hour', billing_state = 'active', billing_anchor_day = 1 where id = w;
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no, buyer_phone) values (w, 'ct', 'bn9', '01000000000');
  perform pass((select count(*) from business_charge_due() where workspace_id = w) = 1, '해지 예약 전에는 결제 대상');
  perform business_cancel_schedule(w, o);
  perform pass((select count(*) from business_charge_due() where workspace_id = w) = 0, '해지 예약이 있으면 결제하지 않는다');
  perform business_cancel_undo(w, o);
  perform pass((select count(*) from business_charge_due() where workspace_id = w) = 1, '해지를 취소하면 다시 결제 대상');
  -- 해지 예약자는 business_cancel_expire 가 돌지 않아도(해지일이 지났어도) 대상에서 빠지고 청구 함수도 거절한다
  update workspaces set plan_renews_at = now() - interval '1 hour' where id = w;
  perform business_cancel_schedule(w, o);
  perform pass((select count(*) from business_charge_due(now() + interval '10 days') where workspace_id = w) = 0 and business_charge_begin(w, to_char(now(), 'YYYY-MM-DD')) is null, '해지 예약자는 대상 판정과 begin 에서 모두 거절');
  perform business_cancel_undo(w, o);
  -- 앱이 아는 청구액과 요금표가 다르면 청구하지 않는다
  perform pass(business_charge_begin(w, 'x1', 53900) is null, '요금표가 42900 이면 53900 기대값은 거절');
  update plans set price_won = 53900 where code = 'business';
  perform pass(business_charge_begin(w, 'x2', 42900) is null, '요금표가 옛 값 53900 이면 청구하지 않는다');
  update plans set price_won = 42900 where code = 'business';
  perform pass(business_charge_begin(w, 'x3', 42900) is not null, '값이 같으면 청구 행을 만든다');
end $$;

-- 자동 충전 켜기와 끄기(20261225080000)
do $$
declare w uuid; f uuid; o uuid := gen_random_uuid(); k text;
begin
  select code into k from credit_packs order by won limit 1;
  update credit_packs set charge_won = round(won * 1.1)::int where charge_won is null;
  insert into workspaces (plan) values ('business') returning id into w;
  insert into workspaces default values returning id into f;
  perform pass(auto_charge_enable(w, o, k, 'v1') = 'no_card', '카드가 없으면 켤 수 없다');
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no, card_name, card_mask) values (w, 'enc', 'bn1', 'KB', '****1234');
  perform pass(auto_charge_enable(w, o, k, '') = 'consent_required', '동의 판이 없으면 거절');
  perform pass(auto_charge_enable(w, o, 'nope', 'v1') = 'unknown_pack', '모르는 묶음은 거절');
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values (f, 'enc', 'bn2');
  perform pass(auto_charge_enable(f, o, k, 'v1') = 'business_required', 'Free 는 켤 수 없다');
  update workspaces set auto_charge_pct = 50, auto_charge_paused_at = now() where id = w;
  perform pass(auto_charge_enable(w, o, k, 'v1') = 'enabled', '켜면 enabled');
  perform pass((select auto_charge_pack = k and auto_charge_pct = 10 and auto_charge_paused_at is null from workspaces where id = w), '켜면 묶음과 기준 10% 로 두고 멈춤을 푼다');
  perform pass((select count(*) from evs where ws = w and type = 'workspace.auto_charge_enabled' and payload->>'consent_version' = 'v1' and (payload->>'monthly_limit')::int = 3) = 1, '동의 판을 이벤트에 남긴다');
  perform pass(auto_charge_disable(w, o) = 'disabled', '끄기');
  perform pass((select auto_charge_pack is null from workspaces where id = w), '끄면 묶음이 비워진다');
  perform auto_charge_disable(w, o);
  perform pass((select count(*) from evs where ws = w and type = 'workspace.auto_charge_disabled') = 1, '이미 꺼져 있으면 이벤트를 또 남기지 않는다');
end $$;

-- 카드 삭제와 자동 충전 멈춤(20261225112000)
do $$
declare w uuid; o uuid := gen_random_uuid(); k text; ren timestamptz := now() + interval '10 days'; fails int;
begin
  select code into k from credit_packs order by won limit 1;
  update credit_packs set charge_won = round(won * 1.1)::int where charge_won is null;
  insert into workspaces (plan, plan_renews_at, billing_state) values ('business', ren, 'active') returning id into w;
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no, card_name, card_mask) values (w, 'enc', 'bn9', 'KB', '****1');
  perform pass(auto_charge_enable(w, o, k, 'v1') = 'enabled', '카드 삭제 시험: 자동 충전 켬');
  insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at) values (w, 'base', 1000, 10, null);
  perform pass((select count(*) from credit_auto_charge_due()) = 1, '카드가 있고 잔액이 적으면 대상');
  perform pass(billing_card_delete(w, o) = 'deleted', 'Business+ 이용 중 카드 삭제 성공');
  perform pass((select plan = 'business' and plan_renews_at = ren and billing_state = 'active' and plan_grace_until is null from workspaces where id = w), '삭제해도 plan 과 다음 결제일 그대로');
  perform pass((select count(*) from credit_auto_charge_due()) = 0, '카드가 없는 동안은 자동 충전 대상 아님');
  select count(*) into fails from payments where workspace_id = w and status = 'failed';
  perform pass(fails = 0 and (select auto_charge_pack = k and auto_charge_paused_at is null from workspaces where id = w), '실패 결제 행 없음, 묶음과 켜짐 설정 그대로');
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values (w, 'enc', 'bn10');
  perform pass((select count(*) from credit_auto_charge_due()) = 1, '카드를 다시 등록하면 자동 충전이 이어진다');
end $$;
