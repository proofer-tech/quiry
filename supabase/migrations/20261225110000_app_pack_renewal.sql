-- 개별팩 카드 결제 2: 매달 결제, 실패와 유예, 빼기 예약, Business+ 전환, 전액 취소. 티켓 5faaf51f, 요구 39e6f14f(결제 요구 7~12). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261225104000_app_pack_pay.sql(e8ecffe4), 20261225050000_business_card_billing.sql. 이 파일은 그 뒤에 적용한다.
-- 적용 순서: (1) 이 파일 (2) 앱 배포(매달 결제와 빼기 호출) (3) PACK_PAY_ENABLED 를 켠다. 코드가 먼저 나가도 PACK_PAY_ENABLED 가 꺼져 있으면 이 파일의 함수를 부르지 않는다.
-- 외부 호출은 하지 않는다. billPay 는 앱이 한다. 정기 작업은 app_pack_charge_due, app_pack_remove_expire, app_pack_billing_expire 를 business_charge_due 와 같은 주기로 부른다.
-- 결제 행이 없는 운영자 수동 팩은 workspaces.pack_renews_at 이 null 이라 어느 함수도 청구하지 않고 건드리지 않는다.

alter table public.workspace_app_packs add column if not exists remove_at timestamptz;
comment on column public.workspace_app_packs.remove_at is '빼기 예약. 이 시각(다음 결제일)부터 결제하지 않고 팩을 끈다. null 이면 예약 없음.';
alter table public.workspaces add column if not exists pack_grace_until timestamptz;
comment on column public.workspaces.pack_grace_until is '개별팩 매달 결제 실패 유예 끝. Business+ 의 plan_grace_until 과 같은 7일. 끝나면 팩을 모두 끄고 Free 로 내린다.';
alter table public.payments drop constraint if exists payments_pack_mode_check;
alter table public.payments add constraint payments_pack_mode_check check (pack_mode in ('start', 'add', 'renew'));

-- 빼기 예약(소유자 동작). 결제 중인 개별팩(pack_renews_at 있음)만. 반환: scheduled | none(대상 없음)
create or replace function public.app_pack_remove_schedule(p_ws uuid, p_packs text[], p_actor uuid) returns text
language plpgsql security definer set search_path = public as $$
declare w workspaces; n int;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into w from workspaces where id = p_ws and deleted_at is null for update;
  if not found or w.plan <> 'free' or w.pack_renews_at is null then return 'none'; end if;
  update workspace_app_packs set remove_at = w.pack_renews_at where workspace_id = p_ws and pack = any (p_packs) and remove_at is null;
  get diagnostics n = row_count;
  if n = 0 then return 'none'; end if;
  perform emit_event(p_ws, 'app_pack.remove_scheduled', 'workspace', p_ws, jsonb_build_object('type', 'operator', 'id', p_actor),
    jsonb_build_object('packs', p_packs, 'effective_at', w.pack_renews_at, 'visibility', 'internal', 'console', true));
  return 'scheduled';
end $$;

-- 빼기 되돌리기. 다음 결제일 전에만. 반환: undone | none
create or replace function public.app_pack_remove_undo(p_ws uuid, p_packs text[], p_actor uuid) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  update workspace_app_packs set remove_at = null where workspace_id = p_ws and pack = any (p_packs) and remove_at is not null and remove_at > now();
  get diagnostics n = row_count;
  if n = 0 then return 'none'; end if;
  perform emit_event(p_ws, 'app_pack.remove_undone', 'workspace', p_ws, jsonb_build_object('type', 'operator', 'id', p_actor),
    jsonb_build_object('packs', p_packs, 'visibility', 'internal', 'console', true));
  return 'undone';
end $$;

-- 한 워크스페이스의 지난 빼기 예약을 적용한다. 모두 빠지면 Free(결제 끝). 호출자가 워크스페이스 락을 쥐고 있어야 한다. 빠진 팩 수를 돌려준다.
create or replace function public.app_pack_remove_apply(p_ws uuid, p_now timestamptz) returns int
language plpgsql security definer set search_path = public as $$
declare n int; v_left int;
begin
  delete from workspace_app_packs where workspace_id = p_ws and remove_at is not null and remove_at <= p_now;
  get diagnostics n = row_count;
  if n = 0 then return 0; end if;
  select count(*) into v_left from workspace_app_packs where workspace_id = p_ws;
  if v_left = 0 then update workspaces set pack_renews_at = null, pack_grace_until = null where id = p_ws; end if;
  perform emit_event(p_ws, 'app_pack.removed', 'workspace', p_ws, jsonb_build_object('type', 'system'),
    jsonb_build_object('count', n, 'all_removed', v_left = 0, 'visibility', 'internal', 'console', true));
  return n;
end $$;

create or replace function public.app_pack_remove_expire(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select distinct a.workspace_id from workspace_app_packs a where a.remove_at is not null and a.remove_at <= p_now order by 1 loop
    perform pg_advisory_xact_lock(hashtext('credit:' || r.workspace_id::text));
    n := n + app_pack_remove_apply(r.workspace_id, p_now);
  end loop;
  return n;
end $$;

-- 매달 결제 실패: 7일 유예를 시작한다(이미 유예 중이면 그대로). 첫 결제와 더하기 결제 실패는 이 함수를 부르지 않는다(아무것도 켜지 않았다).
create or replace function public.app_pack_payment_failed(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update workspaces set pack_grace_until = now() + interval '7 days' where id = p_ws and plan = 'free' and pack_renews_at is not null and pack_grace_until is null;
  if found then
    perform emit_event(p_ws, 'workspace.billing_failed', 'workspace', p_ws, jsonb_build_object('type', 'system'),
      jsonb_build_object('grace_until', (select pack_grace_until from workspaces where id = p_ws), 'console', true));
  end if;
end $$;

-- 지금 결제를 시도할 개별팩 매달 결제. 결제하지는 않는다. business_charge_due 와 같은 규칙: 첫 시도는 결제일이 지났고 유예 중이 아닐 때,
-- 재시도는 유예 안에서 실패 시작 + 1, 3, 5일에 2, 3, 4번째(최대 4번). 같은 회차에 requested, paid, unknown 이 있으면 제외(30분 넘은 requested 는 business_charge_due 가 unknown 으로 바꾼다).
-- 카드가 없으면 결제할 수 없으므로 실패로 보고 유예를 시작한다(무료로 계속 켜 두지 않기 위해). 지난 빼기 예약은 먼저 적용한다.
create or replace function public.app_pack_charge_due(p_now timestamptz default now())
returns table (workspace_id uuid, cycle text, attempt int) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare w record; v_cycle text; v_failed int; v_start timestamptz; v_off int[] := array[1, 3, 5];
begin
  perform app_pack_remove_expire(p_now);
  for w in select ws.id, ws.pack_renews_at, ws.pack_grace_until from workspaces ws
    where ws.plan = 'free' and ws.deleted_at is null and ws.pack_renews_at is not null
      and exists (select 1 from workspace_app_packs a where a.workspace_id = ws.id) order by ws.id loop
    if not exists (select 1 from workspace_billing_cards c where c.workspace_id = w.id) then
      if w.pack_renews_at <= p_now and w.pack_grace_until is null then perform app_pack_payment_failed(w.id); end if;
      continue;
    end if;
    v_cycle := 'packrenew:' || to_char(w.pack_renews_at at time zone 'Asia/Seoul', 'YYYY-MM-DD');
    if exists (select 1 from payments x where x.workspace_id = w.id and x.billing_cycle = v_cycle and x.status in ('requested', 'paid', 'unknown')) then continue; end if;
    select count(*) into v_failed from payments x where x.workspace_id = w.id and x.billing_cycle = v_cycle and x.status = 'failed';
    if w.pack_grace_until is null then
      if w.pack_renews_at > p_now or v_failed > 0 then continue; end if;
    else
      if w.pack_grace_until <= p_now or v_failed < 1 or v_failed > array_length(v_off, 1) then continue; end if;
      v_start := w.pack_grace_until - interval '7 days';
      if p_now < v_start + v_off[v_failed] * interval '1 day' then continue; end if;
    end if;
    return query select w.id, v_cycle, v_failed + 1;
  end loop;
end $$;

-- 매달 결제 요청 행을 먼저 만든다(외부 호출 전). 쓰는 팩의 월 공급가를 합산해 한 번에 청구한다(빼기 예약한 팩은 이미 빠졌다). p_expected 가 다르면 null.
-- p_cycle 은 app_pack_charge_due 가 준 값('packrenew:YYYY-MM-DD')이어야 한다. null: 해당 없음, 같은 회차 진행 중, 금액 불일치.
create or replace function public.app_pack_renew_begin(p_ws uuid, p_cycle text, p_expected int default null, p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w workspaces; v_sum int; v_vat int; v_amt int; v_id uuid; v_items jsonb; v_packs text[];
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into w from workspaces where id = p_ws and deleted_at is null;
  if not found or w.plan <> 'free' or w.pack_renews_at is null then return null; end if;
  if p_cycle is distinct from 'packrenew:' || to_char(w.pack_renews_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') then return null; end if;
  perform app_pack_remove_apply(p_ws, p_now);
  select sum(k.price_won), jsonb_agg(jsonb_build_object('pack', k.code, 'price', k.price_won) order by k.code), array_agg(k.code order by k.code)
    into v_sum, v_items, v_packs from workspace_app_packs a join app_packs k on k.code = a.pack where a.workspace_id = p_ws;
  if v_sum is null or v_sum <= 0 then return null; end if;
  v_vat := round(v_sum * 0.1)::int;
  v_amt := v_sum + v_vat;
  if p_expected is not null and v_amt <> p_expected then return null; end if;
  insert into payments (workspace_id, kind, amount, vat, status, billing_cycle, pack_items, pack_mode, pack_supply, created_at)
    values (p_ws, 'app_pack', v_amt, v_vat, 'requested', p_cycle, v_items, 'renew', v_sum, p_now)
    on conflict (workspace_id, billing_cycle) where billing_cycle is not null and status in ('requested', 'paid', 'unknown') do nothing returning id into v_id;
  if v_id is null then return null; end if;
  return jsonb_build_object('id', v_id, 'amount', v_amt, 'supply', v_sum, 'vat', v_vat, 'mode', 'renew', 'packs', v_packs);
end $$;

-- 유예가 끝난 개별팩을 모두 끄고 Free 로 내린다(결제 끝). business 의 credit_billing_expire 와 같은 자리에서 부른다.
create or replace function public.app_pack_billing_expire(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from workspaces where plan = 'free' and pack_renews_at is not null and pack_grace_until is not null and pack_grace_until <= p_now and deleted_at is null order by id loop
    perform pg_advisory_xact_lock(hashtext('credit:' || r.id::text));
    delete from workspace_app_packs where workspace_id = r.id;
    update workspaces set pack_renews_at = null, pack_grace_until = null where id = r.id;
    perform emit_event(r.id, 'workspace.plan_downgraded', 'workspace', r.id, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'payment_failed', 'packs', true, 'console', true));
    n := n + 1;
  end loop;
  return n;
end $$;

-- 결제가 끝난 행으로 팩을 켜고 크레딧을 지급한다(20261225104000 과 같고 매달 결제 갱신을 더했다). 매달 결제는 크레딧을 주지 않는다(월 지급은 1일 credit_monthly).
create or replace function public.app_pack_settle(p_pay uuid) returns text
language plpgsql security definer set search_path = public as $$
declare p payments; v_ws uuid; v_anchor int; w workspaces; v_next timestamptz;
begin
  select workspace_id into v_ws from payments where id = p_pay and kind = 'app_pack';
  if not found then return 'missing'; end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || v_ws::text));
  select * into p from payments where id = p_pay for update;
  if p.pack_settled_at is not null then return 'already'; end if;
  if p.status <> 'paid' then return 'unpaid'; end if;
  if p.pack_mode = 'renew' then
    select * into w from workspaces where id = p.workspace_id for update;
    if w.pack_renews_at is not null then
      v_anchor := coalesce(w.billing_anchor_day, extract(day from w.pack_renews_at at time zone 'Asia/Seoul')::int);
      v_next := business_next_renewal(w.pack_renews_at, v_anchor);
      if v_next <= now() then v_next := business_next_renewal(now(), v_anchor); end if;
      update workspaces set pack_renews_at = v_next, pack_grace_until = null where id = p.workspace_id;
    end if;
  else
    insert into workspace_app_packs (workspace_id, pack) select p.workspace_id, i->>'pack' from jsonb_array_elements(p.pack_items) i on conflict do nothing;
    if p.pack_mode = 'start' then
      v_anchor := extract(day from p.created_at at time zone 'Asia/Seoul')::int;
      update workspaces set billing_anchor_day = v_anchor, pack_renews_at = business_next_renewal(p.created_at, v_anchor) where id = p.workspace_id;
    end if;
    perform app_pack_grant(p.workspace_id, p.pack_credits, p.id, p.created_at, 'pay');
  end if;
  update payments set pack_settled_at = now() where id = p.id;
  perform emit_event(p.workspace_id, 'payment.paid', 'payment', p.id, jsonb_build_object('type', 'system'),
    jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'mode', p.pack_mode, 'packs', p.pack_items, 'console', true));
  return 'settled';
end $$;

-- billPay 결과 기록(20261225104000 과 같고 매달 결제 실패가 유예를 시작한다). 첫 시작과 더하기 실패는 아무것도 켜지 않는다.
create or replace function public.app_pack_charge_result(p_pay uuid, p_outcome text, p_mul_no text default null, p_error text default null) returns text
language plpgsql security definer set search_path = public as $$
declare p payments; v_ws uuid; v_ref text := nullif(p_mul_no, '');
begin
  select workspace_id into v_ws from payments where id = p_pay and kind = 'app_pack';
  if not found then return 'missing'; end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || v_ws::text));
  select * into p from payments where id = p_pay for update;
  if p.status <> 'requested' then return p.status; end if;
  if p_outcome = 'paid' then
    update payments set status = 'paid', provider_ref = v_ref, paid_at = now() where id = p.id;
    perform app_pack_settle(p.id);
    return 'paid';
  elsif p_outcome = 'failed' then
    update payments set status = 'failed', raw = jsonb_build_object('error', left(coalesce(p_error, ''), 200)) where id = p.id;
    if p.pack_mode = 'renew' then perform app_pack_payment_failed(p.workspace_id); end if;
    perform emit_event(p.workspace_id, 'payment.failed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'mode', p.pack_mode, 'grace_until', (select pack_grace_until from workspaces where id = p.workspace_id), 'console', true));
    return 'failed';
  elsif p_outcome = 'unknown' then
    update payments set status = 'unknown', raw = jsonb_build_object('error', left(coalesce(p_error, ''), 200)) where id = p.id;
    perform emit_event(p.workspace_id, 'payment.unconfirmed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'reason', 'no_response', 'console', true));
    return 'unknown';
  end if;
  raise exception 'bad_outcome:%', p_outcome;
end $$;

-- Business 활성화. 20261225050000 과 같고 둘을 고쳤다.
--  (1) 시작과 전환(이미 Business 가 아니었고 p_pay 가 있을 때): 남은 크레딧은 그대로 두고 월 크레딧(100만)을 더한다. 결제 하나에 한 번만(payment_id 로 묶인 묶음이 있으면 건너뜀).
--      이번 달 base 묶음이 없으면(1일 credit_monthly 전에 시작) 그 묶음 자체를 100만으로 만들어 곧 도는 월 지급과 겹치지 않게 한다. 있으면 만료일이 같은 grant 묶음을 더한다.
--      개별팩을 결제 중이었으면 그 팩은 Business+ 가 모두 포함하므로 지우고 팩 결제를 끝낸다(운영자 팩은 pack_renews_at 이 없어 그대로).
--  (2) 갱신(이미 Business)이거나 p_pay 가 없으면 지금처럼 이번 달 base 를 채우는 차액만 더한다. 1일 월 지급과 겹치지 않는다.
drop function if exists public.business_activate(uuid);
create or replace function public.business_activate(p_ws uuid, p_pay uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_period text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'); v_end timestamptz; v_amt bigint; b credit_buckets; v_id uuid;
  o workspaces; v_anchor int; v_base timestamptz; v_next timestamptz; v_start boolean; v_has_base boolean;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into o from workspaces where id = p_ws for update;
  v_start := o.plan <> 'business' and p_pay is not null;
  if o.plan = 'business' and o.billing_anchor_day is not null then v_anchor := o.billing_anchor_day;
  else v_anchor := extract(day from now() at time zone 'Asia/Seoul')::int; end if;
  v_base := case when o.plan = 'business' and o.plan_renews_at is not null then o.plan_renews_at else now() end;
  v_next := business_next_renewal(v_base, v_anchor);
  if v_next <= now() then v_next := business_next_renewal(now(), v_anchor); end if;
  if o.plan <> 'business' and o.pack_renews_at is not null then
    delete from workspace_app_packs where workspace_id = p_ws;
    update workspaces set pack_renews_at = null, pack_grace_until = null where id = p_ws;
  end if;
  update workspaces set plan = 'business', billing_state = 'active', plan_grace_until = null, plan_renews_at = v_next, billing_anchor_day = v_anchor where id = p_ws;
  v_amt := plan_value(p_ws, 'monthly_credits');
  if v_amt is null then return; end if;
  v_end := (date_trunc('month', now() at time zone 'Asia/Seoul') + interval '1 month') at time zone 'Asia/Seoul';
  select * into b from credit_buckets where workspace_id = p_ws and kind = 'base' and period = v_period for update;
  v_has_base := found;
  if v_start then
    if not exists (select 1 from credit_buckets where payment_id = p_pay) then
      if v_has_base then
        perform app_pack_grant(p_ws, v_amt, p_pay, now(), 'business');
      else
        insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at, period, payment_id) values (p_ws, 'base', v_amt, v_amt, v_end, v_period, p_pay) returning id into v_id;
        insert into credit_ledger (workspace_id, bucket_id, delta, reason) values (p_ws, v_id, v_amt, 'grant');
        update workspaces set credit_balance = credit_balance + v_amt where id = p_ws;
      end if;
    end if;
  elsif v_has_base then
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

-- business_charge_result: 20261225050000 과 같고 business_activate 에 결제 행 id 를 넘긴다.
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
    perform business_activate(p.workspace_id, p.id);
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

-- 통보 처리: 20261225104000 과 같고 (1) 개별팩 결제 전액 취소 시 그 결제의 팩을 끄고 (2) 개별팩 매달 결제 실패 통보(16, 71)가 유예를 시작하고 (3) Business 통보가 결제 행 id 를 business_activate 에 넘긴다.
create or replace function public.payapp_process(p_notice bigint) returns text
language plpgsql security definer set search_path = public as $$
declare n payapp_notices; v_ws uuid; v_kind text; v_price int; v_pack credit_packs; v_pay uuid; v_bucket uuid; v_res text; v_state text; v_biz int; v_req payments;
  p payments; b credit_buckets; v_orig int; v_won int; v_claw bigint; v_key text; v_cid bigint; v_sum int; v_full boolean; v_pid uuid; v_ap payments;
begin
  select * into n from payapp_notices where id = p_notice for update;
  if not found then return 'failed'; end if;
  if n.state <> 'received' then return n.state; end if;
  begin
    if not n.verified then raise exception 'unverified'; end if;
    v_state := coalesce(n.raw->>'pay_state', '');
    if v_state in ('9', '64', '70', '71') then
      select * into p from payments where provider = 'payapp' and provider_ref = coalesce(nullif(n.raw->>'orig_mul_no', ''), n.mul_no) for update;
      if not found then raise exception 'cancel_no_payment'; end if;
      perform pg_advisory_xact_lock(hashtext('credit:' || p.workspace_id::text));
      v_orig := coalesce(nullif(n.raw->>'orig_price', '')::int, p.amount);
      v_full := v_state in ('9', '64');
      v_won := case when v_full then p.amount else least(coalesce(nullif(n.raw->>'price', '')::int, 0), p.amount) end;
      v_key := v_state || ':' || coalesce(nullif(n.raw->>'mul_no', ''), '') || ':' || coalesce(n.raw->>'price', '');
      insert into payment_cancels (payment_id, dedupe_key, pay_state, won) values (p.id, p.provider_ref || '/' || v_key, v_state, v_won)
        on conflict (dedupe_key) do nothing returning id into v_cid;
      if v_cid is null then
        update payapp_notices set state = 'duplicate', processed_at = now() where id = n.id;
        return 'duplicate';
      end if;
      select * into b from credit_buckets where payment_id = p.id for update;
      v_claw := 0;
      if found and b.remaining > 0 then
        v_claw := case when v_full then b.remaining else least(b.remaining, (b.amount::numeric * v_won / greatest(v_orig, 1))::bigint) end;
        if v_claw > 0 then
          update credit_buckets set remaining = remaining - v_claw where id = b.id;
          insert into credit_ledger (workspace_id, bucket_id, delta, reason, ref_type, ref_id) values (p.workspace_id, b.id, -v_claw, 'refund', 'payment', p.id::text);
          update workspaces set credit_balance = credit_balance - v_claw where id = p.workspace_id;
        end if;
      end if;
      update payment_cancels set credits = v_claw where id = v_cid;
      select coalesce(sum(won), 0) into v_sum from payment_cancels where payment_id = p.id;
      if p.status = 'paid' and (v_full or v_sum >= p.amount) then update payments set status = 'cancelled' where id = p.id; end if;
      -- Business 전액 취소는 Free 로 내린다(plan 변경 트리거가 잠금을 이어서 처리).
      if p.kind = 'subscription' and (v_full or v_sum >= p.amount) and exists (select 1 from workspaces where id = p.workspace_id and plan = 'business') then
        update workspaces set plan = 'free', billing_state = 'lapsed', plan_grace_until = null, plan_renews_at = null where id = p.workspace_id;
        perform emit_event(p.workspace_id, 'workspace.plan_downgraded', 'workspace', p.workspace_id, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'payment_cancelled', 'console', true));
      end if;
      -- 개별팩 전액 취소: 그 결제로 켠 팩을 끄고 더 쓰는 팩이 없으면 결제를 끝낸다(크레딧은 위에서 남은 만큼만 거뒀다). 부분 취소는 팩을 끄지 않는다.
      if p.kind = 'app_pack' and (v_full or v_sum >= p.amount) then
        delete from workspace_app_packs where workspace_id = p.workspace_id and pack in (select i->>'pack' from jsonb_array_elements(p.pack_items) i);
        if not exists (select 1 from workspace_app_packs where workspace_id = p.workspace_id) then
          update workspaces set pack_renews_at = null, pack_grace_until = null where id = p.workspace_id;
        end if;
      end if;
      perform emit_event(p.workspace_id, 'payment.cancelled', 'payment', p.id, jsonb_build_object('type', 'system'),
        jsonb_build_object('pay_state', v_state, 'won', v_won, 'credits_taken', v_claw, 'console', true));
      update payapp_notices set state = 'processed', processed_at = now() where id = n.id;
      return 'processed';
    end if;
    v_ws := split_part(coalesce(n.raw->>'var1', ''), ':', 1)::uuid;
    v_kind := split_part(coalesce(n.raw->>'var1', ''), ':', 2);
    if v_state in ('16', '71') and v_kind = 'apppack' then
      select * into v_ap from payments where id = split_part(n.raw->>'var1', ':', 3)::uuid and workspace_id = v_ws and kind = 'app_pack';
      if found and v_ap.pack_mode = 'renew' and v_ap.status in ('requested', 'unknown', 'failed') then
        perform pg_advisory_xact_lock(hashtext('credit:' || v_ws::text));
        perform app_pack_payment_failed(v_ws);
      end if;
      update payapp_notices set state = 'processed', processed_at = now() where id = n.id;
      return 'processed';
    end if;
    if v_state <> '4' then
      update payapp_notices set state = 'ignored', error = 'pay_state:' || v_state, processed_at = now() where id = n.id;
      return 'ignored';
    end if;
    if n.mul_no is null then raise exception 'no_mul_no'; end if;
    v_price := (n.raw->>'price')::int;
    if not exists (select 1 from workspaces where id = v_ws) then raise exception 'no_workspace'; end if;
    perform pg_advisory_xact_lock(hashtext('credit:' || v_ws::text));
    if v_kind = 'business' then
      select price_won into v_biz from plans where code = 'business';
      if v_biz is null or v_price <> v_biz then raise exception 'unknown_business_price:%', v_price; end if;
      insert into payments (workspace_id, kind, amount, vat, status, provider_ref, raw, paid_at)
        values (v_ws, 'subscription', v_price, v_price - round(v_price / 1.1)::int, 'paid', n.mul_no, n.raw, now())
        on conflict (provider, provider_ref) where provider_ref is not null do nothing returning id into v_pay;
      if v_pay is null then
        update payapp_notices set state = 'duplicate', processed_at = now() where id = n.id;
        return 'duplicate';
      end if;
      perform business_activate(v_ws, v_pay);
      update payapp_notices set state = 'processed', processed_at = now() where id = n.id;
      return 'processed';
    end if;
    if v_kind = 'apppack' then
      -- 개별팩 결제: var1 = <워크스페이스>:apppack:<결제 행 id>. billPay 결과(app_pack_charge_result)와 같은 행을 찾아 같은 app_pack_settle 로 켠다.
      v_pid := split_part(n.raw->>'var1', ':', 3)::uuid;
      select * into v_ap from payments where id = v_pid and workspace_id = v_ws and kind = 'app_pack' for update;
      if not found then raise exception 'no_app_pack_payment'; end if;
      if v_ap.amount <> v_price then raise exception 'amount_mismatch:%:%', v_ap.amount, v_price; end if;
      if v_ap.status = 'paid' and v_ap.provider_ref = n.mul_no then
        update payapp_notices set state = 'duplicate', processed_at = now() where id = n.id;
        return 'duplicate';
      end if;
      if v_ap.status = 'paid' and v_ap.provider_ref is not null then raise exception 'other_mul_no:%', v_ap.provider_ref; end if;
      if v_ap.status not in ('requested', 'unknown', 'failed', 'paid') then raise exception 'bad_status:%', v_ap.status; end if;
      update payments set status = 'paid', provider_ref = n.mul_no, raw = n.raw, paid_at = coalesce(paid_at, now()) where id = v_ap.id;
      perform app_pack_settle(v_ap.id);
      update payapp_notices set state = 'processed', processed_at = now() where id = n.id;
      return 'processed';
    end if;
    if v_kind <> 'pack' then raise exception 'bad_kind:%', v_kind; end if;
    select * into v_pack from credit_packs where charge_won = v_price;
    if not found then raise exception 'unknown_pack_price:%', v_price; end if;
    select * into v_req from payments where provider = 'payapp' and provider_ref = n.mul_no for update;
    if found and v_req.amount <> v_price then raise exception 'amount_mismatch:%:%', v_req.amount, v_price; end if;
    if found and v_req.status = 'requested' then
      update payments set status = 'paid', paid_at = now(), raw = n.raw where id = v_req.id returning id into v_pay;
    elsif not found then
      insert into payments (workspace_id, kind, amount, vat, status, provider_ref, raw, paid_at)
        values (v_ws, 'pack', v_price, v_price - v_pack.won, 'paid', n.mul_no, n.raw, now()) returning id into v_pay;
    end if;
    if v_pay is null then
      update payapp_notices set state = 'duplicate', processed_at = now() where id = n.id;
      return 'duplicate';
    end if;
    insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at, payment_id)
      values (v_ws, 'pack', v_pack.credits, v_pack.credits, now() + interval '1 year', v_pay) returning id into v_bucket;
    insert into credit_ledger (workspace_id, bucket_id, delta, reason, ref_type, ref_id) values (v_ws, v_bucket, v_pack.credits, 'grant', 'payment', v_pay::text);
    update workspaces set credit_balance = credit_balance + v_pack.credits where id = v_ws;
    perform credits_unlock(v_ws);
    update payapp_notices set state = 'processed', processed_at = now() where id = n.id;
    return 'processed';
  exception when others then
    get stacked diagnostics v_res = message_text;
    update payapp_notices set state = 'failed', error = left(v_res, 300), processed_at = now() where id = n.id;
    begin
      v_ws := split_part(coalesce(n.raw->>'var1', ''), ':', 1)::uuid;
      if exists (select 1 from workspaces where id = v_ws) then
        perform emit_event(v_ws, 'payment.grant_failed', 'workspace', v_ws, jsonb_build_object('type', 'system'),
          jsonb_build_object('notice_id', n.id, 'mul_no', n.mul_no, 'pay_state', n.raw->>'pay_state', 'error', left(v_res, 200), 'console', true));
      end if;
    exception when others then null;
    end;
    return 'failed';
  end;
end $$;

revoke all on function public.app_pack_remove_schedule(uuid, text[], uuid), public.app_pack_remove_undo(uuid, text[], uuid), public.app_pack_remove_apply(uuid, timestamptz),
  public.app_pack_remove_expire(timestamptz), public.app_pack_payment_failed(uuid), public.app_pack_charge_due(timestamptz), public.app_pack_renew_begin(uuid, text, int, timestamptz),
  public.app_pack_billing_expire(timestamptz), public.app_pack_settle(uuid), public.app_pack_charge_result(uuid, text, text, text), public.business_activate(uuid, uuid),
  public.business_charge_result(uuid, text, text, text), public.payapp_process(bigint) from public, anon, authenticated;
grant execute on function public.app_pack_remove_schedule(uuid, text[], uuid), public.app_pack_remove_undo(uuid, text[], uuid), public.app_pack_remove_apply(uuid, timestamptz),
  public.app_pack_remove_expire(timestamptz), public.app_pack_payment_failed(uuid), public.app_pack_charge_due(timestamptz), public.app_pack_renew_begin(uuid, text, int, timestamptz),
  public.app_pack_billing_expire(timestamptz), public.app_pack_settle(uuid), public.app_pack_charge_result(uuid, text, text, text), public.business_activate(uuid, uuid),
  public.business_charge_result(uuid, text, text, text), public.payapp_process(bigint) to service_role;
