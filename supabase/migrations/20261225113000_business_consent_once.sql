-- Business+ 시작 동의는 첫 결제 한 번에만 쓴다(티켓 0c4a1aa5, 요구 9e6bb0ca). 운영 DB 에는 사람이 적용한다. 선행: 20261225070000, 20261225110000.
-- (1) 동의 기록에 소진 시각(consumed_at)을 둔다. 첫 결제가 끝나는 두 경로(결제 응답, 통보) 모두 business_activate 를 거치므로 거기서 소진한다. 증적 행은 지우지 않는다.
-- (2) business_charge_begin 이 첫 결제(init:) 요청 행을 만들기 전에 소진되지 않은 동의와 진행 중인 첫 결제 요청 없음을 확인한다(옛 앱 코드가 불러도 거절).
-- (3) business_charge_result 의 merged 경로가 요청 행을 지울 때 회차(billing_cycle)를 먼저 도착한 통보 행에 옮긴다.
alter table public.business_consents add column if not exists consumed_at timestamptz;

-- 이미 결제한 적이 있거나 Business 인 워크스페이스의 옛 동의는 소진된 것으로 본다(전액 취소 뒤 옛 동의로 재결제되는 것을 막는다).
update public.business_consents set consumed_at = now() where consumed_at is null and (
  workspace_id in (select workspace_id from public.payments where kind = 'subscription' and status in ('paid', 'cancelled'))
  or workspace_id in (select id from public.workspaces where plan = 'business'));

create or replace function public.business_consent_get(p_ws uuid) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from business_consents where workspace_id = p_ws and consumed_at is null)
$$;

-- business_activate 를 감싼다: 원래 함수는 business_activate_core 로 이름을 바꾸고, 같은 이름의 새 함수가 부른 뒤 동의를 소진한다.
do $$ begin
  if not exists (select 1 from pg_proc where proname = 'business_activate_core') then
    alter function public.business_activate(uuid, uuid) rename to business_activate_core;
  end if;
end $$;
create or replace function public.business_activate(p_ws uuid, p_pay uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform business_activate_core(p_ws, p_pay);
  update business_consents set consumed_at = now() where workspace_id = p_ws and consumed_at is null;
end $$;

-- business_charge_begin: 20261225050000 과 같고 첫 결제(init:) 회차에만 (a) 소진되지 않은 동의가 있어야 하고 (b) 진행 중인 첫 결제 요청(requested, unknown)이 없어야 한다.
-- 앱 코드가 아니라 DB 함수가 거절하므로, 이미 열린 탭이 옛 앱 코드(동의 확인 없이 이 함수를 부름)로 불러도 청구 요청 전에 null 이 돌아간다. 같은 잠금 안이라 동시 요청도 한 번만 통과한다.
drop function if exists public.business_start_begin(uuid, text, int);
create or replace function public.business_charge_begin(p_ws uuid, p_cycle text, p_expected int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_amt int; v_id uuid; v_plan text; v_cancel timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select plan, plan_cancel_at into v_plan, v_cancel from workspaces where id = p_ws and deleted_at is null;
  if v_plan is null or v_cancel is not null then return null; end if;
  if p_cycle like 'init:%' then
    if v_plan = 'business' then return null; end if;
    if not exists (select 1 from business_consents where workspace_id = p_ws and consumed_at is null) then return null; end if;
    if exists (select 1 from payments where workspace_id = p_ws and billing_cycle like 'init:%' and status in ('requested', 'unknown')) then return null; end if;
  end if;
  select price_won into v_amt from plans where code = 'business';
  if v_amt is null or v_amt <= 0 then return null; end if;
  if p_expected is not null and v_amt <> p_expected then return null; end if;
  insert into payments (workspace_id, kind, amount, vat, status, billing_cycle)
    values (p_ws, 'subscription', v_amt, v_amt - round(v_amt / 1.1)::int, 'requested', p_cycle)
    on conflict (workspace_id, billing_cycle) where billing_cycle is not null and status in ('requested', 'paid', 'unknown') do nothing returning id into v_id;
  if v_id is null then return null; end if;
  return jsonb_build_object('id', v_id, 'amount', v_amt);
end $$;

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
      update payments set billing_cycle = p.billing_cycle where provider = p.provider and provider_ref = v_ref and billing_cycle is null; -- 통보가 만든 행에 회차를 남긴다(지운 행의 회차 유실 방지)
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

revoke all on function public.business_charge_begin(uuid, text, int), public.business_activate(uuid, uuid), public.business_activate_core(uuid, uuid),
  public.business_charge_result(uuid, text, text, text), public.business_consent_get(uuid) from public, anon, authenticated;
grant execute on function public.business_charge_begin(uuid, text, int), public.business_activate(uuid, uuid), public.business_activate_core(uuid, uuid),
  public.business_charge_result(uuid, text, text, text) to service_role;
