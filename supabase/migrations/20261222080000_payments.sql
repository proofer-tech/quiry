-- 결제 1(설계/크레딧과-플랜.md 7절, 13절, 티켓 fc66fcda). PayApp 통보 원문 저장, 결제 기록, 충전 지급 한 트랜잭션. 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222030000_credit_ledger.sql(묶음, 원장), 20261222050000_credit_lock.sql(credits_unlock).

-- 충전 묶음: 결제 금액(VAT 포함)으로 지급량을 찾는다. 화면의 ChargePanel 과 같은 값이다.
create table if not exists public.credit_packs (
  code text primary key,
  won int not null unique check (won > 0),
  credits bigint not null check (credits > 0)
);
insert into public.credit_packs (code, won, credits) values ('pack1', 4900, 100000), ('pack2', 22000, 500000), ('pack3', 78400, 2000000) on conflict do nothing;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  provider text not null default 'payapp' check (provider = 'payapp'),
  kind text not null check (kind in ('subscription', 'pack')),
  amount int not null check (amount >= 0),
  vat int not null default 0,
  status text not null default 'requested' check (status in ('requested', 'paid', 'failed', 'cancelled', 'refunded')),
  provider_ref text,
  raw jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists payments_provider_ref on public.payments (provider, provider_ref) where provider_ref is not null;
create index if not exists payments_ws on public.payments (workspace_id, created_at desc);
alter table public.credit_buckets drop constraint if exists credit_buckets_payment_fk;
alter table public.credit_buckets add constraint credit_buckets_payment_fk foreign key (payment_id) references public.payments (id);

-- 통보 원문. 검증 결과와 상관없이 먼저 저장하고 그다음 처리한다(PayApp 에는 결제내역 조회가 없어 놓치면 복구할 길이 약하다).
create table if not exists public.payapp_notices (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  raw jsonb not null,
  verified boolean not null default false,
  mul_no text,
  state text not null default 'received' check (state in ('received', 'processed', 'duplicate', 'ignored', 'failed')),
  error text,
  processed_at timestamptz
);
create index if not exists payapp_notices_mul on public.payapp_notices (mul_no);
alter table public.credit_packs enable row level security;
alter table public.payments enable row level security;
alter table public.payapp_notices enable row level security;
revoke all on public.credit_packs, public.payments, public.payapp_notices from anon, authenticated;

create or replace function public.payapp_receive(p_raw jsonb, p_verified boolean) returns bigint
language sql security definer set search_path = public as $$
  insert into payapp_notices (raw, verified, mul_no) values (p_raw, p_verified, nullif(p_raw->>'mul_no', '')) returning id
$$;

-- 처리. 한 트랜잭션: 결제 행, pack 묶음(유효 1년), 원장 grant, 잔액 캐시, credits_unlock. 같은 mul_no 는 한 번만.
-- 반환: processed | duplicate | ignored | failed. var1 은 'workspace_id:pack|business'. pay_state 4 만 결제 완료로 본다.
create or replace function public.payapp_process(p_notice bigint) returns text
language plpgsql security definer set search_path = public as $$
declare n payapp_notices; v_ws uuid; v_kind text; v_price int; v_pack credit_packs; v_pay uuid; v_bucket uuid; v_res text;
begin
  select * into n from payapp_notices where id = p_notice for update;
  if not found then return 'failed'; end if;
  if n.state <> 'received' then return n.state; end if;
  begin
    if not n.verified then raise exception 'unverified'; end if;
    if coalesce(n.raw->>'pay_state', '') <> '4' then
      update payapp_notices set state = 'ignored', error = 'pay_state:' || coalesce(n.raw->>'pay_state', ''), processed_at = now() where id = n.id;
      return 'ignored';
    end if;
    if n.mul_no is null then raise exception 'no_mul_no'; end if;
    v_ws := split_part(coalesce(n.raw->>'var1', ''), ':', 1)::uuid;
    v_kind := split_part(coalesce(n.raw->>'var1', ''), ':', 2);
    v_price := (n.raw->>'price')::int;
    if not exists (select 1 from workspaces where id = v_ws) then raise exception 'no_workspace'; end if;
    if v_kind = 'business' then
      -- 정기결제는 다음 티켓. 여기서는 지급하지 않고 원문만 남긴다.
      update payapp_notices set state = 'ignored', error = 'kind_business_pending', processed_at = now() where id = n.id;
      return 'ignored';
    end if;
    if v_kind <> 'pack' then raise exception 'bad_kind:%', v_kind; end if;
    select * into v_pack from credit_packs where won = v_price;
    if not found then raise exception 'unknown_pack_price:%', v_price; end if;
    perform pg_advisory_xact_lock(hashtext('credit:' || v_ws::text));
    insert into payments (workspace_id, kind, amount, vat, status, provider_ref, raw, paid_at)
      values (v_ws, 'pack', v_price, v_price - round(v_price / 1.1)::int, 'paid', n.mul_no, n.raw, now())
      on conflict (provider, provider_ref) where provider_ref is not null do nothing returning id into v_pay;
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
    -- 서브트랜잭션이 되돌아가 지급은 남지 않는다. 원문은 남기고 실패로 표시한다.
    get stacked diagnostics v_res = message_text;
    update payapp_notices set state = 'failed', error = left(v_res, 300), processed_at = now() where id = n.id;
    return 'failed';
  end;
end $$;

-- 환불 틀(13절). 결제 후 7일 안이면 안 쓴 몫을 돌려준다. 실제 PayApp 취소 호출은 이 함수 밖에서 하고, 반환한 금액으로 부분 취소한다.
-- 반환: 돌려줄 금액(원). 7일이 지났거나 이미 환불했거나 쓸 게 없으면 0. 아직 어디서도 부르지 않는다.
create or replace function public.payapp_refund(p_payment uuid) returns int
language plpgsql security definer set search_path = public as $$
declare p payments; b credit_buckets; v_won int;
begin
  select * into p from payments where id = p_payment for update;
  if not found or p.status <> 'paid' or p.kind <> 'pack' or p.paid_at < now() - interval '7 days' then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || p.workspace_id::text));
  select * into b from credit_buckets where payment_id = p.id for update;
  if not found or b.remaining <= 0 then return 0; end if;
  v_won := round(p.amount::numeric * b.remaining / b.amount)::int;
  update credit_buckets set remaining = 0 where id = b.id;
  insert into credit_ledger (workspace_id, bucket_id, delta, reason, ref_type, ref_id) values (p.workspace_id, b.id, -b.remaining, 'refund', 'payment', p.id::text);
  update workspaces set credit_balance = credit_balance - b.remaining where id = p.workspace_id;
  update payments set status = case when b.remaining = b.amount then 'refunded' else status end where id = p.id;
  return v_won;
end $$;

revoke all on function public.payapp_receive(jsonb, boolean), public.payapp_process(bigint), public.payapp_refund(uuid) from public, anon, authenticated;
grant execute on function public.payapp_receive(jsonb, boolean), public.payapp_process(bigint), public.payapp_refund(uuid) to service_role;
