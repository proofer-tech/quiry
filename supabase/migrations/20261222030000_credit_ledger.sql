-- 크레딧 장부(설계/크레딧과-플랜.md 3절, 4절, 티켓 e37e32c9). 차감만 기록하고 잠그지 않는다. 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222010000_plans_table.sql (plans, plan_value).

alter table public.workspaces add column if not exists credit_balance bigint not null default 0;
comment on column public.workspaces.credit_balance is '화면용 잔액 캐시. 장부 함수가 같은 트랜잭션에서 갱신한다(원본은 credit_buckets).';

create table if not exists public.credit_rates (
  meter text not null,
  rate int not null check (rate >= 0),
  effective_from timestamptz not null default '2000-01-01',
  primary key (meter, effective_from)
);
comment on table public.credit_rates is '미터별 단가. 차감 시각에 유효한(effective_from 이 가장 늦은) 행을 읽고 원장 rate 에 적는다.';
insert into public.credit_rates (meter, rate) values
  ('conversation', 90), ('form_response', 30), ('send_mail', 10), ('link_click', 1), ('consent', 1),
  ('api', 0), ('sms', 900), ('lms', 2250), ('alimtalk', 650), ('widget_visitor', 0)
on conflict do nothing;

create table if not exists public.credit_buckets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('base', 'pack', 'grant')),
  amount bigint not null check (amount >= 0),
  remaining bigint not null check (remaining >= 0),
  expires_at timestamptz,
  payment_id uuid,
  period text,
  created_at timestamptz not null default now()
);
comment on column public.credit_buckets.period is 'base 묶음의 지급 달(KST, YYYY-MM). 같은 달 중복 지급을 막는다.';
create unique index if not exists credit_buckets_base_period on public.credit_buckets (workspace_id, period) where kind = 'base';
create index if not exists credit_buckets_ws_exp on public.credit_buckets (workspace_id, expires_at) where remaining > 0;

create table if not exists public.credit_ledger (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  bucket_id uuid references public.credit_buckets (id),
  delta bigint not null,
  reason text not null check (reason in ('grant', 'consume', 'expire', 'refund')),
  meter text,
  ref_type text,
  ref_id text,
  rate int,
  created_at timestamptz not null default now()
);
comment on table public.credit_ledger is '한 줄씩만 쌓는다. 고치지 않는다. 한 차감이 여러 묶음에 걸치면 묶음마다 한 줄이라 unique 는 bucket_id 를 포함한다(consume 만).';
create unique index if not exists credit_ledger_consume_once on public.credit_ledger (meter, ref_type, ref_id, bucket_id) where reason = 'consume' and bucket_id is not null;
create unique index if not exists credit_ledger_consume_once_unbucketed on public.credit_ledger (meter, ref_type, ref_id) where reason = 'consume' and bucket_id is null;
create index if not exists credit_ledger_ref on public.credit_ledger (meter, ref_type, ref_id);
create index if not exists credit_ledger_ws on public.credit_ledger (workspace_id, created_at desc);

alter table public.credit_rates enable row level security;
alter table public.credit_buckets enable row level security;
alter table public.credit_ledger enable row level security;
revoke all on public.credit_rates, public.credit_buckets, public.credit_ledger from anon, authenticated;

-- 차감. 반환값은 모자란 양(0 이면 성공)이고 모자라면 장부는 그대로다. 같은 (meter, ref_type, ref_id)로 다시 부르면 0 을 돌려주고 아무것도 하지 않는다.
-- base 먼저, 그다음 만료가 빠른 pack/grant 순. 단가 0 은 기록하지 않는다. Partner(monthly_credits null)는 묶음을 건드리지 않고 원장만 쌓는다.
create or replace function public.consume_credit(p_ws uuid, p_meter text, p_qty int, p_ref_type text, p_ref_id text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_rate int; v_cost bigint; v_need bigint; v_take bigint; b record;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'bad_qty' using errcode = 'P0001'; end if;
  select rate into v_rate from credit_rates where meter = p_meter and effective_from <= now() order by effective_from desc limit 1;
  if v_rate is null then raise exception 'unknown_meter:%', p_meter; end if;
  v_cost := v_rate::bigint * p_qty;
  if v_cost = 0 then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  if exists (select 1 from credit_ledger where meter = p_meter and ref_type is not distinct from p_ref_type and ref_id is not distinct from p_ref_id and reason = 'consume') then
    return 0;
  end if;
  if plan_value(p_ws, 'monthly_credits') is null then
    insert into credit_ledger (workspace_id, delta, reason, meter, ref_type, ref_id, rate) values (p_ws, -v_cost, 'consume', p_meter, p_ref_type, p_ref_id, v_rate);
    return 0;
  end if;
  if coalesce((select sum(remaining) from credit_buckets where workspace_id = p_ws and remaining > 0 and (expires_at is null or expires_at > now())), 0) < v_cost then
    return v_cost - coalesce((select sum(remaining) from credit_buckets where workspace_id = p_ws and remaining > 0 and (expires_at is null or expires_at > now())), 0);
  end if;
  v_need := v_cost;
  for b in select id, remaining from credit_buckets
           where workspace_id = p_ws and remaining > 0 and (expires_at is null or expires_at > now())
           order by (kind = 'base') desc, expires_at nulls last, created_at, id for update loop
    exit when v_need = 0;
    v_take := least(b.remaining, v_need);
    update credit_buckets set remaining = remaining - v_take where id = b.id;
    insert into credit_ledger (workspace_id, bucket_id, delta, reason, meter, ref_type, ref_id, rate) values (p_ws, b.id, -v_take, 'consume', p_meter, p_ref_type, p_ref_id, v_rate);
    v_need := v_need - v_take;
  end loop;
  update workspaces set credit_balance = credit_balance - v_cost where id = p_ws;
  return 0;
end $$;

-- 반환. 그 ref 의 차감을 묶음에 되돌린다(이미 만료된 묶음 몫은 돌려주지 않는다). 두 번 불러도 한 번만 돌려준다.
-- 반환값은 되돌린 양이다. 차감이 없었거나 이미 반환했으면 0.
create or replace function public.credit_refund(p_ws uuid, p_meter text, p_ref_type text, p_ref_id text)
returns bigint language plpgsql security definer set search_path = public as $$
declare r record; v_sum bigint := 0; v_bal bigint := 0;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  if exists (select 1 from credit_ledger where workspace_id = p_ws and meter = p_meter and ref_type is not distinct from p_ref_type and ref_id is not distinct from p_ref_id and reason = 'refund') then
    return 0;
  end if;
  for r in select bucket_id, delta, rate from credit_ledger
           where workspace_id = p_ws and meter = p_meter and ref_type is not distinct from p_ref_type and ref_id is not distinct from p_ref_id and reason = 'consume' loop
    if r.bucket_id is not null then
      -- 이미 만료된 묶음은 되살리지 않는다(되돌려도 쓸 수 없고 소멸 잡이 다시 거두면 캐시가 어긋난다).
      continue when (select expires_at is not null and expires_at <= now() from credit_buckets where id = r.bucket_id);
      update credit_buckets set remaining = remaining - r.delta where id = r.bucket_id;
      v_bal := v_bal - r.delta;
    end if;
    v_sum := v_sum - r.delta;
    insert into credit_ledger (workspace_id, bucket_id, delta, reason, meter, ref_type, ref_id, rate) values (p_ws, r.bucket_id, -r.delta, 'refund', p_meter, p_ref_type, p_ref_id, r.rate);
  end loop;
  if v_bal <> 0 then update workspaces set credit_balance = credit_balance + v_bal where id = p_ws; end if;
  return v_sum;
end $$;

-- 월 작업: 지난(expires_at 이 지난) 묶음의 남은 양을 expire 로 적어 0 으로 만들고, KST 달(p_now 기준)의 base 를 지급한다.
-- 지급은 plans.monthly_credits(plan_override 반영)가 null 이 아닌 워크스페이스만, 달마다 한 번(멱등). 매달 1일(KST)이 아니면 p_force 가 아닌 한 아무것도 하지 않는다.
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
    v_amt := plan_value(w.id, 'monthly_credits');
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

revoke all on function public.consume_credit(uuid, text, int, text, text), public.credit_refund(uuid, text, text, text), public.credit_monthly(timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.consume_credit(uuid, text, int, text, text), public.credit_refund(uuid, text, text, text), public.credit_monthly(timestamptz, boolean) to service_role;

-- 매달 1일 00:00 KST = 전날 15:00 UTC 라 cron 식으로 쓸 수 없어 매일 15:00 UTC 에 돌리고 함수가 KST 1일만 통과시킨다.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'credit_monthly';
    perform cron.schedule('credit_monthly', '0 15 * * *', 'select public.credit_monthly()');
  end if;
end $$;
