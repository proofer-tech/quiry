-- 해지 예약 정리(20261225090000) 시험. 실행: sh scripts/test-cancel-clear.sh
create role authenticated; create role anon; create role service_role;
create table plans (code text primary key, monthly_credits bigint, rank int);
insert into plans values ('free', 100000, 0), ('business', 1000000, 10);
create table workspaces (id uuid primary key default gen_random_uuid(), deleted_at timestamptz, plan text not null default 'free', plan_override jsonb);
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select p.monthly_credits from workspaces w join plans p on p.code = w.plan where w.id = ws $$;
create table unlock_calls (ws uuid); create table evs (ws uuid, type text, payload jsonb);
create function credits_unlock(p_ws uuid, p_limit int default 1000) returns int language plpgsql as $$ begin insert into unlock_calls values (p_ws); return 0; end $$;
create function emit_event(ws uuid, t text, a text, b uuid, c jsonb, d jsonb) returns void language sql as $$ insert into evs values (ws, t, d) $$;
create table app_packs (code text primary key, app text not null, price_won int not null, monthly_credits bigint not null);
insert into app_packs values ('form', 'form', 14900, 400000), ('link', 'link', 9900, 250000);
create table workspace_app_packs (workspace_id uuid not null references workspaces(id) on delete cascade, pack text not null references app_packs(code), enabled_at timestamptz not null default now(), primary key (workspace_id, pack));
alter table workspaces add column auto_charge_pack text, add column auto_charge_pct int not null default 10, add column auto_charge_paused_at timestamptz, add column plan_grace_until timestamptz;
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222080000_payments.sql
\i supabase/migrations/20261222090000_business_billing.sql
\i supabase/migrations/20261223020000_app_pack_credits.sql
alter table workspaces add column if not exists billing_state text, add column if not exists billing_anchor_day int, add column if not exists plan_cancel_at timestamptz, add column if not exists plan_renews_at timestamptz, add column if not exists slug text, add column if not exists name text;
alter table plans add column if not exists price_won int;
update plans set price_won = 42900 where code = 'business';
\i supabase/migrations/20261224000000_payapp_billing_card.sql
\i supabase/migrations/20261225010000_payapp_cancel.sql
\i supabase/migrations/20261225020000_payapp_charge.sql
\i supabase/migrations/20261225030000_business_cancel.sql
\i supabase/migrations/20261225040000_payapp_checkout.sql
\i supabase/migrations/20261225050000_business_card_billing.sql
\i supabase/migrations/20261225090000_business_cancel_clear.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare w uuid; b jsonb; due int; n int;
begin
  insert into workspaces (plan, plan_renews_at, billing_anchor_day) values ('business', now() + interval '10 days', 5) returning id into w;
  perform business_cancel_schedule(w, null);
  perform pass((select plan_cancel_at from workspaces where id = w) is not null, '해지 예약이 생긴다');
  -- 결제 전액 취소나 유예 만료 대신 plan 을 직접 내린다(같은 갱신 경로)
  update workspaces set plan = 'free', plan_renews_at = null where id = w;
  perform pass((select plan_cancel_at from workspaces where id = w) is null, 'Free 로 내려가면 plan_cancel_at 이 지워진다');
  b := business_charge_begin(w, 'init:T1', 42900);
  perform pass(b is not null and (b->>'amount')::int = 42900, 'Free 가 된 뒤 business_charge_begin 이 새 행을 만든다');
  -- 결제창 통보로 다시 Business
  perform business_activate(w);
  perform pass((select plan = 'business' and plan_cancel_at is null from workspaces where id = w), '다시 Business, 해지 예약 없음');
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values (w, 'x', 'b1');
  update workspaces set plan_renews_at = now() - interval '1 minute' where id = w;
  select count(*) into due from business_charge_due(now()) where workspace_id = w;
  perform pass(due = 1, '다음 결제일에 business_charge_due 대상이다');
  perform pass(business_cancel_expire(now()) = 0 and (select plan from workspaces where id = w) = 'business', 'business_cancel_expire 로 내려가지 않는다');
  -- 예약 중인 Business 는 그대로 유지된다(트리거가 Business 유지 갱신에는 손대지 않는다)
  perform business_cancel_schedule(w, null);
  update workspaces set plan = 'business' where id = w;
  perform pass((select plan_cancel_at from workspaces where id = w) is not null, 'Business 유지 갱신은 예약을 지우지 않는다');
end $$;
