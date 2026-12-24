-- Business+ 카드 결제(등록한 카드로 billPay). 티켓 20db8c17, 요청 83ef5309. 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222090000_business_billing.sql, 20261224000000_payapp_billing_card.sql(카드 표). 해지 예약(plan_cancel_at, 20261225030000_business_cancel.sql)이 있는 워크스페이스는 결제하지 않는다.
-- 적용 순서: (1) 이 파일 (2) 앱 배포 (3) 나중에 PAYAPP_ENABLED 를 켠다. 코드가 먼저 나가도 PAYAPP_ENABLED 가 꺼져 있으면 이 파일의 함수를 부르지 않는다.
-- 이 파일의 함수는 외부 호출을 하지 않는다. billPay 는 앱이 한다. 금액은 plans.price_won(VAT 포함 청구액)에서만 읽는다.

alter table public.workspaces add column if not exists plan_cancel_at timestamptz; -- 20261225030000_business_cancel.sql 과 같은 정의(순서와 무관하게 적용되도록)
alter table public.workspaces add column if not exists billing_anchor_day int check (billing_anchor_day between 1 and 31);
comment on column public.workspaces.billing_anchor_day is 'Business 결제일(KST 일자). 말일 가입자도 갱신일이 앞당겨지지 않게 매달 이 일자에 맞춘다(없는 달은 말일).';

alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check check (status in ('requested', 'paid', 'failed', 'cancelled', 'refunded', 'unknown'));
alter table public.payments add column if not exists billing_cycle text;
comment on column public.payments.billing_cycle is '카드 결제 회차: 갱신일(KST, YYYY-MM-DD) 또는 첫 결제 init:YYYY-MM-DD. 같은 회차에 requested, paid, unknown 은 하나만(이중 청구 방지). failed 는 여럿.';
create unique index if not exists payments_billing_cycle_active on public.payments (workspace_id, billing_cycle)
  where billing_cycle is not null and status in ('requested', 'paid', 'unknown');

-- 다음 결제일: p_from 의 다음 달 p_anchor 일(없는 달은 말일), 시각은 p_from 의 KST 시각. 예: 1-31 -> 2-28 -> 3-31.
create or replace function public.business_next_renewal(p_from timestamptz, p_anchor int) returns timestamptz
language sql immutable as $$
  with k as (select p_from at time zone 'Asia/Seoul' as t),
  m as (select date_trunc('month', t) + interval '1 month' as first, t - date_trunc('day', t) as tod from k)
  select (first + (least(p_anchor, extract(day from first + interval '1 month' - interval '1 day')::int) - 1) * interval '1 day' + tod) at time zone 'Asia/Seoul' from m
$$;

-- Business 활성화: 기존 동작에 결제일 고정을 더한다. 이미 Business 면 이전 갱신일 기준으로 다음 달 결제일을 잡아 늦게 결제돼도 밀리지 않는다.
create or replace function public.business_activate(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_period text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'); v_end timestamptz; v_amt bigint; b credit_buckets; v_id uuid;
  o workspaces; v_anchor int; v_base timestamptz; v_next timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into o from workspaces where id = p_ws for update;
  if o.plan = 'business' and o.billing_anchor_day is not null then v_anchor := o.billing_anchor_day;
  else v_anchor := extract(day from now() at time zone 'Asia/Seoul')::int; end if;
  v_base := case when o.plan = 'business' and o.plan_renews_at is not null then o.plan_renews_at else now() end;
  v_next := business_next_renewal(v_base, v_anchor);
  if v_next <= now() then v_next := business_next_renewal(now(), v_anchor); end if;
  update workspaces set plan = 'business', billing_state = 'active', plan_grace_until = null, plan_renews_at = v_next, billing_anchor_day = v_anchor where id = p_ws;
  v_amt := plan_value(p_ws, 'monthly_credits');
  if v_amt is null then return; end if;
  v_end := (date_trunc('month', now() at time zone 'Asia/Seoul') + interval '1 month') at time zone 'Asia/Seoul';
  select * into b from credit_buckets where workspace_id = p_ws and kind = 'base' and period = v_period for update;
  if found then
    if v_amt > b.amount then
      update credit_buckets set amount = v_amt, remaining = remaining + (v_amt - b.amount) where id = b.id;
      insert into credit_ledger (workspace_id, bucket_id, delta, reason) values (p_ws, b.id, v_amt - b.amount, 'grant');
      update workspaces set credit_balance = credit_balance + (v_amt - b.amount) where id = p_ws;
    end if;
  else
    insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at, period) values (p_ws, 'base', v_amt, v_amt, v_end, v_period) returning id into v_id;
    insert into credit_ledger (workspace_id, bucket_id, delta, reason) values (p_ws, v_id, v_amt, 'grant');
    update workspaces set credit_balance = credit_balance + v_amt where id = p_ws;
  end if;
  perform credits_unlock(p_ws);
end $$;

-- 등록한 카드(암호문)와 구매자 전화. 앱이 결제 직전에만 읽는다.
create or replace function public.business_charge_card(p_ws uuid) returns table (enc_bill text, buyer_phone text)
language sql security definer set search_path = public as $$
  select c.enc_bill, c.buyer_phone from workspace_billing_cards c where c.workspace_id = p_ws
$$;

-- 지금 결제를 시도할 Business. 결제하지는 않는다.
-- 첫 시도: plan_renews_at 이 지났고 유예 중이 아님. 재시도: 유예 안(실패 시작 + 1, 3, 5일에 2, 3, 4번째 시도, 최대 4번).
-- 같은 회차에 requested, paid, unknown 이 있으면 제외한다. 30분이 넘도록 결과가 기록되지 않은 requested 는 unknown 으로 바꾸고 알린다(자동 재청구 안 함).
create or replace function public.business_charge_due(p_now timestamptz default now())
returns table (workspace_id uuid, cycle text, attempt int) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare w record; p record; v_cycle text; v_failed int; v_start timestamptz; v_off int[] := array[1, 3, 5];
begin
  for p in select id, workspace_id as ws, billing_cycle as cyc, amount from payments where status = 'requested' and billing_cycle is not null and created_at < now() - interval '30 minutes' order by created_at loop
    update payments set status = 'unknown', raw = coalesce(raw, '{}'::jsonb) || jsonb_build_object('error', 'result_not_recorded') where id = p.id and status = 'requested';
    perform emit_event(p.ws, 'payment.unconfirmed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.cyc, 'amount', p.amount, 'reason', 'result_not_recorded', 'console', true));
  end loop;
  for w in select ws.id, ws.plan_renews_at, ws.plan_grace_until from workspaces ws
    where ws.plan = 'business' and ws.deleted_at is null and ws.plan_renews_at is not null and ws.plan_cancel_at is null
      and exists (select 1 from workspace_billing_cards c where c.workspace_id = ws.id) order by ws.id loop
    v_cycle := to_char(w.plan_renews_at at time zone 'Asia/Seoul', 'YYYY-MM-DD');
    if exists (select 1 from payments x where x.workspace_id = w.id and x.billing_cycle = v_cycle and x.status in ('requested', 'paid', 'unknown')) then continue; end if;
    select count(*) into v_failed from payments x where x.workspace_id = w.id and x.billing_cycle = v_cycle and x.status = 'failed';
    if w.plan_grace_until is null then
      if w.plan_renews_at > p_now or v_failed > 0 then continue; end if;
    else
      if w.plan_grace_until <= p_now or v_failed < 1 or v_failed > array_length(v_off, 1) then continue; end if;
      v_start := w.plan_grace_until - interval '7 days';
      if p_now < v_start + v_off[v_failed] * interval '1 day' then continue; end if;
    end if;
    return query select w.id, v_cycle, v_failed + 1;
  end loop;
end $$;

-- 결제 요청 행을 먼저 만든다(외부 호출 전). 같은 회차에 이미 진행, 완료, 확인 대상인 행이 있으면 null. 첫 결제(init:)는 이미 Business 면 null.
-- 돌려주는 amount 는 plans.price_won(VAT 포함 청구액).
create or replace function public.business_charge_begin(p_ws uuid, p_cycle text, p_expected int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_amt int; v_id uuid; v_plan text; v_cancel timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select plan, plan_cancel_at into v_plan, v_cancel from workspaces where id = p_ws and deleted_at is null;
  if v_plan is null or v_cancel is not null then return null; end if; -- 해지 예약자는 청구하지 않는다(business_cancel_expire 가 실패해도)
  if p_cycle like 'init:%' and v_plan = 'business' then return null; end if;
  select price_won into v_amt from plans where code = 'business';
  if v_amt is null or v_amt <= 0 then return null; end if;
  if p_expected is not null and v_amt <> p_expected then return null; end if; -- 앱이 아는 청구액과 요금표가 다르면 청구하지 않는다(가격 개편 마이그레이션 전 옛 값 방지)
  insert into payments (workspace_id, kind, amount, vat, status, billing_cycle)
    values (p_ws, 'subscription', v_amt, v_amt - round(v_amt / 1.1)::int, 'requested', p_cycle)
    on conflict (workspace_id, billing_cycle) where billing_cycle is not null and status in ('requested', 'paid', 'unknown') do nothing returning id into v_id;
  if v_id is null then return null; end if;
  return jsonb_build_object('id', v_id, 'amount', v_amt);
end $$;

-- billPay 결과를 한 트랜잭션에서 기록한다. outcome: paid | failed | unknown. requested 가 아닌 행은 건드리지 않는다.
-- paid: 결제 완료와 Business 활성화(다음 결제일), 이벤트 payment.paid. 통보가 먼저 와 같은 mul_no 로 이미 처리됐으면 내 행을 지우고 이벤트만 남긴다(merged).
-- failed: 이벤트 payment.failed, 이미 Business 면 7일 유예 시작(이미 유예 중이면 그대로).
-- unknown: 응답을 받지 못해 결과를 모름. 자동 재청구하지 않고 payment.unconfirmed 이벤트로 알린다.
create or replace function public.business_charge_result(p_pay uuid, p_outcome text, p_mul_no text default null, p_error text default null) returns text
language plpgsql security definer set search_path = public as $$
declare p payments; v_ref text := nullif(p_mul_no, ''); v_n int; v_grace timestamptz;
begin
  select * into p from payments where id = p_pay for update;
  if not found or p.status <> 'requested' then return coalesce(p.status, 'missing'); end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || p.workspace_id::text));
  if p_outcome = 'paid' then
    if v_ref is not null and exists (select 1 from payments x where x.provider = p.provider and x.provider_ref = v_ref and x.id <> p.id) then
      delete from payments where id = p.id;
      perform emit_event(p.workspace_id, 'payment.paid', 'payment', p.id, jsonb_build_object('type', 'system'),
        jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'merged', true, 'console', true));
      return 'merged';
    end if;
    update payments set status = 'paid', provider_ref = v_ref, paid_at = now() where id = p.id;
    perform business_activate(p.workspace_id);
    perform emit_event(p.workspace_id, 'payment.paid', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'console', true));
    return 'paid';
  elsif p_outcome = 'failed' then
    update payments set status = 'failed', raw = jsonb_build_object('error', left(coalesce(p_error, ''), 200)) where id = p.id;
    perform business_payment_failed(p.workspace_id);
    select plan_grace_until into v_grace from workspaces where id = p.workspace_id;
    select count(*) into v_n from payments where workspace_id = p.workspace_id and billing_cycle = p.billing_cycle and status = 'failed';
    perform emit_event(p.workspace_id, 'payment.failed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'attempt', v_n, 'grace_until', v_grace, 'console', true));
    return 'failed';
  elsif p_outcome = 'unknown' then
    update payments set status = 'unknown', raw = jsonb_build_object('error', left(coalesce(p_error, ''), 200)) where id = p.id;
    perform emit_event(p.workspace_id, 'payment.unconfirmed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'reason', 'no_response', 'console', true));
    return 'unknown';
  end if;
  raise exception 'bad_outcome:%', p_outcome;
end $$;

revoke all on function public.business_next_renewal(timestamptz, int), public.business_activate(uuid), public.business_charge_card(uuid), public.business_charge_due(timestamptz),
  public.business_charge_begin(uuid, text, int), public.business_charge_result(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.business_next_renewal(timestamptz, int), public.business_activate(uuid), public.business_charge_card(uuid), public.business_charge_due(timestamptz),
  public.business_charge_begin(uuid, text, int), public.business_charge_result(uuid, text, text, text) to service_role;
