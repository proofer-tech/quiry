-- 결제 2(설계/크레딧과-플랜.md 7절, 10절 5번, 티켓 72c01c56). Business 정기결제 통보 처리, 실패 7일 유예 뒤 free 강등, 자동 충전 판정.
-- 운영 DB 에는 사람이 적용한다. 멱등. 선행: 20261222080000_payments.sql. PayApp 호출은 앱이 PAYAPP_ENABLED 뒤에서만 한다. 이 파일의 함수는 외부 호출을 하지 않는다.

-- Business 월 요금(VAT 포함 53,900원 = 49,000원 + VAT).
alter table public.plans add column if not exists price_won int;
update public.plans set price_won = 53900 where code = 'business' and price_won is null;

alter table public.workspaces
  add column if not exists billing_state text check (billing_state in ('active', 'past_due', 'lapsed')),
  add column if not exists plan_grace_until timestamptz,
  add column if not exists plan_renews_at timestamptz,
  add column if not exists auto_charge_pack text references public.credit_packs (code),
  add column if not exists auto_charge_pct int not null default 10 check (auto_charge_pct between 1 and 90),
  add column if not exists auto_charge_paused_at timestamptz;
comment on column public.workspaces.plan_grace_until is 'Business 결제 실패 뒤 유예 끝. 이 시각이 지나면 credit_billing_expire 가 free 로 내린다.';
comment on column public.workspaces.auto_charge_pack is '자동 충전으로 결제할 묶음(credit_packs.code). null 이면 자동 충전 꺼짐.';
comment on column public.workspaces.auto_charge_paused_at is '급증 감지로 자동 충전을 멈춘 시각. 소유자가 다시 켜면 null.';

alter table public.payments add column if not exists auto boolean not null default false;

-- Business 활성화: plan=business, 유예 해제, 이번 달 base 를 플랜 크레딧까지 채운다(이미 free base 가 있으면 차액만 더한다).
create or replace function public.business_activate(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_period text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'); v_end timestamptz; v_amt bigint; b credit_buckets; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  update workspaces set plan = 'business', billing_state = 'active', plan_grace_until = null, plan_renews_at = now() + interval '1 month' where id = p_ws;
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

-- 정기결제 실패: 7일 유예를 시작한다(이미 유예 중이면 그대로). 소유자에게 콘솔 알림 이벤트만 남기고 메일은 보내지 않는다.
create or replace function public.business_payment_failed(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update workspaces set billing_state = 'past_due', plan_grace_until = coalesce(plan_grace_until, now() + interval '7 days')
    where id = p_ws and plan = 'business' and plan_grace_until is null;
  if found then
    perform emit_event(p_ws, 'workspace.billing_failed', 'workspace', p_ws, jsonb_build_object('type', 'system'),
      jsonb_build_object('grace_until', (select plan_grace_until from workspaces where id = p_ws), 'console', true));
  end if;
end $$;

-- 유예가 끝난 Business 를 free 로 내린다. plan 변경이 workspaces_plan_unlock 트리거를 타서 연락처 잠금(locked_at 계열), 웹훅 plan_disabled_at, 설문 잠금이 기존 경로로 돈다.
create or replace function public.credit_billing_expire(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from workspaces where plan = 'business' and plan_grace_until is not null and plan_grace_until <= p_now and deleted_at is null order by id loop
    perform pg_advisory_xact_lock(hashtext('credit:' || r.id::text));
    update workspaces set plan = 'free', billing_state = 'lapsed', plan_grace_until = null, plan_renews_at = null where id = r.id;
    perform emit_event(r.id, 'workspace.plan_downgraded', 'workspace', r.id, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'payment_failed', 'console', true));
    n := n + 1;
  end loop;
  return n;
end $$;

-- 통보 처리. 80 단계의 payapp_process 를 확장한다: business 정기결제 지급과 실패 상태, 자동 충전이 미리 만든 requested 결제의 완료.
-- 실패로 보는 pay_state: 16(결제 실패), 71(정기결제 일시정지). 실제 값은 PayApp 연동 매뉴얼로 PAYAPP_ENABLED 를 켜기 전에 확인한다.
create or replace function public.payapp_process(p_notice bigint) returns text
language plpgsql security definer set search_path = public as $$
declare n payapp_notices; v_ws uuid; v_kind text; v_price int; v_pack credit_packs; v_pay uuid; v_bucket uuid; v_res text; v_state text; v_biz int; v_req payments;
begin
  select * into n from payapp_notices where id = p_notice for update;
  if not found then return 'failed'; end if;
  if n.state <> 'received' then return n.state; end if;
  begin
    if not n.verified then raise exception 'unverified'; end if;
    v_state := coalesce(n.raw->>'pay_state', '');
    v_ws := split_part(coalesce(n.raw->>'var1', ''), ':', 1)::uuid;
    v_kind := split_part(coalesce(n.raw->>'var1', ''), ':', 2);
    if v_state in ('16', '71') and v_kind = 'business' then
      if not exists (select 1 from workspaces where id = v_ws) then raise exception 'no_workspace'; end if;
      perform business_payment_failed(v_ws);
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
      perform business_activate(v_ws);
      update payapp_notices set state = 'processed', processed_at = now() where id = n.id;
      return 'processed';
    end if;
    if v_kind <> 'pack' then raise exception 'bad_kind:%', v_kind; end if;
    select * into v_pack from credit_packs where won = v_price;
    if not found then raise exception 'unknown_pack_price:%', v_price; end if;
    select * into v_req from payments where provider = 'payapp' and provider_ref = n.mul_no for update;
    if found and v_req.status = 'requested' then
      update payments set status = 'paid', paid_at = now(), raw = n.raw where id = v_req.id returning id into v_pay;
    elsif not found then
      insert into payments (workspace_id, kind, amount, vat, status, provider_ref, raw, paid_at)
        values (v_ws, 'pack', v_price, v_price - round(v_price / 1.1)::int, 'paid', n.mul_no, n.raw, now()) returning id into v_pay;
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
    return 'failed';
  end;
end $$;

-- 자동 충전 판정. 결제는 하지 않고 지금 결제해야 하는 (워크스페이스, 묶음)을 돌려준다. 앱이 PAYAPP_ENABLED 일 때만 이 결과로 결제를 요청한다.
-- 조건: 묶음이 골라져 있고 멈추지 않았으며 business 가 유예 중이 아님, 이번 달(KST) 자동 결제가 3회 미만, 한 시간 안에 요청한 결제가 없음, 잔액이 이번 유효 묶음 총량의 auto_charge_pct 미만.
-- 급증: 최근 24시간 차감이 앞선 14일 하루 평균의 3배(바닥은 월 크레딧의 1%)를 넘으면 자동 충전을 멈추고 콘솔 알림(workspace.auto_charge_paused)만 남긴다.
create or replace function public.credit_auto_charge_due(p_now timestamptz default now())
returns table (workspace_id uuid, pack_code text, won int, credits bigint) language plpgsql security definer set search_path = public as $$
declare w record; v_av bigint; v_tot bigint; v_24 bigint; v_base numeric; v_floor numeric; v_month timestamptz; v_n int;
begin
  v_month := date_trunc('month', p_now at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  for w in select id, auto_charge_pack, auto_charge_pct from workspaces
    where auto_charge_pack is not null and auto_charge_paused_at is null and deleted_at is null and plan <> 'free' and plan_grace_until is null order by id loop
    perform pg_advisory_xact_lock(hashtext('credit:' || w.id::text));
    select coalesce(sum(remaining), 0), coalesce(sum(amount), 0) into v_av, v_tot from credit_buckets b
      where b.workspace_id = w.id and (expires_at is null or expires_at > p_now) and (remaining > 0 or amount > 0);
    if v_tot <= 0 or v_av * 100 >= v_tot * w.auto_charge_pct then continue; end if;
    select count(*) into v_n from payments p where p.workspace_id = w.id and p.auto and p.status in ('requested', 'paid') and p.created_at >= v_month;
    if v_n >= 3 then continue; end if;
    if exists (select 1 from payments p where p.workspace_id = w.id and p.auto and p.status = 'requested' and p.created_at > p_now - interval '1 hour') then continue; end if;
    select coalesce(-sum(delta), 0) into v_24 from credit_ledger l where l.workspace_id = w.id and reason = 'consume' and created_at > p_now - interval '1 day';
    select coalesce(-sum(delta), 0) / 14.0 into v_base from credit_ledger l where l.workspace_id = w.id and reason = 'consume' and created_at > p_now - interval '15 days' and created_at <= p_now - interval '1 day';
    v_floor := coalesce(plan_value(w.id, 'monthly_credits'), 0) / 100.0;
    if v_24 > 3 * greatest(v_base, v_floor) then
      update workspaces set auto_charge_paused_at = p_now where id = w.id;
      perform emit_event(w.id, 'workspace.auto_charge_paused', 'workspace', w.id, jsonb_build_object('type', 'system'),
        jsonb_build_object('reason', 'surge', 'consumed_24h', v_24, 'daily_avg', round(v_base), 'console', true));
      continue;
    end if;
    return query select w.id, k.code, k.won, k.credits from credit_packs k where k.code = w.auto_charge_pack;
  end loop;
end $$;

-- 자동 충전 결제 요청을 남긴다(앱이 PayApp 요청 직후). 같은 mul_no 로 통보가 오면 payapp_process 가 이 행을 paid 로 바꾼다.
create or replace function public.credit_auto_charge_record(p_ws uuid, p_pack text, p_mul_no text) returns uuid
language sql security definer set search_path = public as $$
  insert into payments (workspace_id, kind, amount, vat, status, provider_ref, auto)
  select p_ws, 'pack', won, won - round(won / 1.1)::int, 'requested', p_mul_no, true from credit_packs where code = p_pack
  on conflict (provider, provider_ref) where provider_ref is not null do nothing returning id
$$;

revoke all on function public.business_activate(uuid), public.business_payment_failed(uuid), public.credit_billing_expire(timestamptz),
  public.credit_auto_charge_due(timestamptz), public.credit_auto_charge_record(uuid, text, text), public.payapp_process(bigint) from public, anon, authenticated;
grant execute on function public.business_activate(uuid), public.business_payment_failed(uuid), public.credit_billing_expire(timestamptz),
  public.credit_auto_charge_due(timestamptz), public.credit_auto_charge_record(uuid, text, text), public.payapp_process(bigint) to service_role;
