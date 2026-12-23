-- 개별팩 크레딧 월 지급과 켜기/끄기(티켓 a66d751a, 설계/크레딧과-플랜.md 15절). 멱등. 운영 DB 에는 사람이 적용한다.
-- 선행: 20261223010000_app_packs.sql, 20261222030000_credit_ledger.sql, 20261222090000_business_billing.sql.
-- 월 지급 크레딧 규칙(monthly_credits_total): 플랜 값이 null(partner)이면 null. plan_override 에 monthly_credits 가 있으면 그 값.
--   plan 이 free 가 아니면(business) 플랜 값 그대로(개별팩은 더하지 않는다, Business+ 가 개별팩 기능을 모두 포함한다).
--   free 인데 개별팩이 있으면 켜진 개별팩 monthly_credits 의 합(free 의 10만은 쓰지 않는다). 개별팩이 없으면 플랜 값.
-- 개별팩 켜기: 이번 달 base 를 위 합계까지 채운다(business_activate 처럼 차액만 더한다). 끄기: 다음 달 지급부터 빠지고 이번 달 base 는 그대로 둔다.
-- 개별팩과 Business+ 사이 전환의 남은 기간 계산은 만들지 않는다(정하지 않음).

create or replace function public.monthly_credits_total(p_ws uuid) returns bigint
language plpgsql stable security definer set search_path = public as $$
declare w record; v bigint; s bigint;
begin
  v := plan_value(p_ws, 'monthly_credits');
  if v is null then return null; end if;
  select plan, plan_override into w from workspaces where id = p_ws;
  if w.plan <> 'free' or (w.plan_override is not null and w.plan_override ? 'monthly_credits') then return v; end if;
  select sum(k.monthly_credits) into s from workspace_app_packs a join app_packs k on k.code = a.pack where a.workspace_id = p_ws;
  return coalesce(s, v);
end $$;

-- 이번 달 base 를 monthly_credits_total 까지 채운다. 이미 그 이상이면 그대로.
create or replace function public.app_pack_topup(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_period text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'); v_end timestamptz; v_amt bigint; b credit_buckets; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  v_amt := monthly_credits_total(p_ws);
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

create or replace function public.app_pack_activate(p_ws uuid, p_pack text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from app_packs where code = p_pack) then raise exception 'unknown_app_pack:%', p_pack; end if;
  insert into workspace_app_packs (workspace_id, pack) values (p_ws, p_pack) on conflict do nothing;
  perform app_pack_topup(p_ws);
end $$;

create or replace function public.app_pack_deactivate(p_ws uuid, p_pack text) returns void
language sql security definer set search_path = public as $$
  delete from workspace_app_packs where workspace_id = p_ws and pack = p_pack
$$;

-- credit_monthly: 지급액을 plan_value 대신 monthly_credits_total 로 구한다(나머지는 20261222030000 과 같다).
create or replace function public.credit_monthly(p_now timestamptz default now(), p_force boolean default false)
returns table (expired bigint, granted int) language plpgsql security definer set search_path = public as $$
declare k record; w record; v_exp bigint := 0; v_gr int := 0; v_period text; v_start timestamptz; v_end timestamptz; v_amt bigint; v_id uuid;
begin
  if not p_force and extract(day from p_now at time zone 'Asia/Seoul') <> 1 then return query select 0::bigint, 0; return; end if;
  v_period := to_char(p_now at time zone 'Asia/Seoul', 'YYYY-MM');
  v_start := (date_trunc('month', p_now at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul';
  v_end := v_start + interval '1 month';
  for k in select id, workspace_id, remaining from credit_buckets where remaining > 0 and expires_at is not null and expires_at <= p_now order by workspace_id, id loop
    perform pg_advisory_xact_lock(hashtext('credit:' || k.workspace_id::text));
    update credit_buckets set remaining = 0 where id = k.id and remaining = k.remaining;
    if found then
      insert into credit_ledger (workspace_id, bucket_id, delta, reason) values (k.workspace_id, k.id, -k.remaining, 'expire');
      update workspaces set credit_balance = credit_balance - k.remaining where id = k.workspace_id;
      v_exp := v_exp + k.remaining;
    end if;
  end loop;
  for w in select id from workspaces where deleted_at is null loop
    v_amt := monthly_credits_total(w.id);
    if v_amt is null then continue; end if;
    perform pg_advisory_xact_lock(hashtext('credit:' || w.id::text));
    insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at, period) values (w.id, 'base', v_amt, v_amt, v_end, v_period)
      on conflict (workspace_id, period) where kind = 'base' do nothing returning id into v_id;
    if v_id is not null then
      insert into credit_ledger (workspace_id, bucket_id, delta, reason) values (w.id, v_id, v_amt, 'grant');
      update workspaces set credit_balance = credit_balance + v_amt where id = w.id;
      v_gr := v_gr + 1;
      v_id := null;
    end if;
  end loop;
  return query select v_exp, v_gr;
end $$;

-- credit_auto_charge_due: 개별팩만 있는 free 워크스페이스도 자동 충전 대상이다(나머지는 20261222090000 과 같다). 수동 충전은 플랜을 보지 않는다.
create or replace function public.credit_auto_charge_due(p_now timestamptz default now())
returns table (workspace_id uuid, pack_code text, won int, credits bigint) language plpgsql security definer set search_path = public as $$
declare w record; v_av bigint; v_tot bigint; v_24 bigint; v_base numeric; v_floor numeric; v_month timestamptz; v_n int;
begin
  v_month := date_trunc('month', p_now at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  for w in select id, auto_charge_pack, auto_charge_pct from workspaces
    where auto_charge_pack is not null and auto_charge_paused_at is null and deleted_at is null and (plan <> 'free' or exists (select 1 from workspace_app_packs a where a.workspace_id = workspaces.id)) and plan_grace_until is null order by id loop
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

revoke all on function public.monthly_credits_total(uuid), public.app_pack_topup(uuid), public.app_pack_activate(uuid, text), public.app_pack_deactivate(uuid, text),
  public.credit_monthly(timestamptz, boolean), public.credit_auto_charge_due(timestamptz) from public, anon, authenticated;
grant execute on function public.monthly_credits_total(uuid), public.app_pack_topup(uuid), public.app_pack_activate(uuid, text), public.app_pack_deactivate(uuid, text),
  public.credit_monthly(timestamptz, boolean), public.credit_auto_charge_due(timestamptz) to service_role;
