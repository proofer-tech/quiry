-- 카드 없는 Business+ 유예(20261225111000) 시험. 실행: sh scripts/test-no-card-grace.sh (postgres 17 필요)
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
\i supabase/migrations/20261225121000_auto_charge_skip_no_card.sql
\i supabase/migrations/20261225111000_business_no_card_grace.sql
\i supabase/migrations/20261225111000_business_no_card_grace.sql -- 다시 적용해도 오류가 없다
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare w uuid; wc uuid; wo uuid; wr uuid; j jsonb; r text;
begin
  perform pass(true, '마이그레이션이 두 번 적용돼도 오류가 없다');
  insert into workspaces (plan, plan_renews_at) values ('business', now() + interval '10 days') returning id into w;
  insert into workspaces (plan, plan_renews_at, plan_cancel_at) values ('business', now() - interval '1 hour', now() - interval '1 hour') returning id into wc;
  insert into workspaces (plan, plan_renews_at) values ('business', null) returning id into wo;
  -- 카드 없는 Business+ 가 결제일을 지난다
  update workspaces set plan_renews_at = now() - interval '1 hour' where id = w;
  perform pass((select count(*) from business_charge_due()) = 0, '카드가 없으면 결제 대상이 아니다');
  perform pass((select plan_grace_until > now() + interval '6 days 23 hours' and billing_state = 'past_due' from workspaces where id = w), '결제일이 지나면 7일 유예가 시작된다');
  perform pass((select count(*) from evs where ws = w and type = 'workspace.billing_failed') = 1, '유예 시작 이벤트 한 번');
  declare g timestamptz := (select plan_grace_until from workspaces where id = w); begin
    perform business_charge_due(); perform business_charge_due();
    perform pass((select plan_grace_until from workspaces where id = w) = g and (select count(*) from evs where ws = w and type = 'workspace.billing_failed') = 1, '정기 작업을 두 번 더 돌려도 유예는 한 번만 시작된다');
  end;
  perform pass((select plan_grace_until is null from workspaces where id = wc) and (select plan_grace_until is null from workspaces where id = wo), '해지 예정과 결제 없이 켠 워크스페이스에는 유예가 없다');
  -- 유예 중 카드를 다시 등록하면 유예 안에서 결제가 다시 시도된다
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no, buyer_phone) values (w, 'v1.a.b.c', '7', '01012345678');
  perform pass((select count(*) from business_charge_due()) = 1 and (select workspace_id from business_charge_due()) = w, '유예 중 카드를 등록하면 결제가 다시 시도된다');
  r := (select cycle from business_charge_due());
  j := business_charge_begin(w, r);
  r := business_charge_result((j->>'id')::uuid, 'paid', 'ng1');
  perform pass(j is not null and r = 'paid' and (select plan_grace_until is null and billing_state = 'active' from workspaces where id = w), '재시도 결제가 성공하면 유예가 풀린다');
end $$;
