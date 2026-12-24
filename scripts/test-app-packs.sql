-- 개별팩 크레딧 월 지급, 켜기/끄기, 자동 충전 대상(20261223020000) 시험. 실행: sh scripts/test-app-packs.sh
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
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222080000_payments.sql
\i supabase/migrations/20261222090000_business_billing.sql
\i supabase/migrations/20261223020000_app_pack_credits.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare w uuid; n bigint;
begin
  insert into workspaces default values returning id into w;
  perform credit_monthly(now(), true);
  perform pass((select credit_balance from workspaces where id = w) = 100000, 'free base 10만으로 시작');
  perform app_pack_activate(w, 'form');
  perform pass((select amount from credit_buckets where workspace_id = w and kind = 'base') = 400000 and (select credit_balance from workspaces where id = w) = 400000, 'form 켜면 base 40만');
  perform app_pack_activate(w, 'link');
  perform pass((select amount from credit_buckets where workspace_id = w and kind = 'base') = 650000 and (select credit_balance from workspaces where id = w) = 650000, 'link 까지 켜면 base 65만(40만 + 25만)');
  perform app_pack_activate(w, 'link');
  perform pass((select credit_balance from workspaces where id = w) = 650000, '같은 개별팩을 또 켜도 그대로');
  -- 다음 달 지급
  perform credit_monthly(now() + interval '1 month', true);
  perform pass((select count(*) from credit_buckets where workspace_id = w and kind = 'base' and amount = 650000) = 2, 'credit_monthly 가 두 개별팩 합 65만 지급');
  -- 끄기: 이번 달은 그대로, 다음 지급부터 빠진다
  perform app_pack_deactivate(w, 'link');
  perform pass((select credit_balance from workspaces where id = w) = 650000 and monthly_credits_total(w) = 400000, '끄면 이번 달은 그대로, 합계는 40만');
  perform app_pack_deactivate(w, 'form');
  perform pass(monthly_credits_total(w) = 100000, '개별팩이 없으면 free 값');
  -- business 는 개별팩을 더하지 않는다
  perform app_pack_activate(w, 'form'); update workspaces set plan = 'business' where id = w;
  perform pass(monthly_credits_total(w) = 1000000, 'business 는 플랜 값');
  -- 충전: 개별팩만 있는 free 도 자동 충전 대상, 수동 충전(pack 결제)은 플랜을 안 본다
  update workspaces set plan = 'free', auto_charge_pack = 'pack2' where id = w;
  update credit_buckets set remaining = 1000 where workspace_id = w and kind = 'base'; update workspaces set credit_balance = 1000 where id = w;
  perform pass((select count(*) from credit_auto_charge_due()) = 1, '개별팩만 있는 free 는 자동 충전 대상');
  perform app_pack_deactivate(w, 'form');
  perform pass((select count(*) from credit_auto_charge_due()) = 0, '개별팩이 없는 free 는 대상 아님');
  perform app_pack_activate(w, 'form');
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','p1','price','22000','var1', w || ':pack'), true);
  perform pass(payapp_process(n) = 'processed', '개별팩 워크스페이스의 pack 결제 통보는 처리된다');
end $$;
