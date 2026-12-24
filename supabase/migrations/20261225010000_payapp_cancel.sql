-- PayApp 통보 처리 바로잡기(티켓 4898a327, 요청 83ef5309). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222090000_business_billing.sql, 20261223020000_app_pack_credits.sql. 적용 순서는 이 파일 먼저, 그다음 앱 배포를 권한다.
-- 앱은 이 파일 없이도 돈다(통보 경로는 payapp_process 반환값만 보고, 자동 충전은 due 가 돌려주는 won 을 그대로 청구한다).
-- 바뀌는 것: (1) 16, 71 을 정기결제 실패로 보지 않는다. (2) 취소 통보 9, 64, 70, 71 처리. (3) credit_packs 에 청구액 charge_won(VAT 포함) 추가.
-- (4) 지급 실패 시 콘솔 이벤트(payment.grant_failed). 실제 값과 필드는 PayApp 매뉴얼 기준이고 추정한 곳은 티켓 결과의 '실결제에서 확인할 것'에 모았다.

alter table public.credit_packs add column if not exists charge_won int;
update public.credit_packs set charge_won = round(won * 1.1)::int where charge_won is null;
alter table public.credit_packs alter column charge_won set not null;
create unique index if not exists credit_packs_charge_won on public.credit_packs (charge_won);
comment on column public.credit_packs.won is '공급가(VAT 별도). 화면이 읽는 값.';
comment on column public.credit_packs.charge_won is '청구액(VAT 포함). PayApp 결제 금액이고 통보 금액과 대조한다.';

-- 취소 통보 한 건당 한 줄. dedupe_key 로 같은 취소 통보가 두 번 와도 한 번만 거둔다.
create table if not exists public.payment_cancels (
  id bigint generated always as identity primary key,
  payment_id uuid not null references public.payments (id) on delete cascade,
  dedupe_key text not null unique,
  pay_state text not null,
  won int not null check (won >= 0),
  credits bigint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.payment_cancels enable row level security;
revoke all on public.payment_cancels from anon, authenticated;

-- 자동 충전 요청 행은 청구액으로 남긴다. VAT = 청구액 - 공급가.
create or replace function public.credit_auto_charge_record(p_ws uuid, p_pack text, p_mul_no text) returns uuid
language sql security definer set search_path = public as $$
  insert into payments (workspace_id, kind, amount, vat, status, provider_ref, auto)
  select p_ws, 'pack', charge_won, charge_won - won, 'requested', p_mul_no, true from credit_packs where code = p_pack
  on conflict (provider, provider_ref) where provider_ref is not null do nothing returning id
$$;

-- 자동 충전 판정: 돌려주는 won 은 이제 청구액(앱이 그대로 PayApp 에 요청하는 금액)이다.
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
    return query select w.id, k.code, coalesce(k.charge_won, k.won), k.credits from credit_packs k where k.code = w.auto_charge_pack;
  end loop;
end $$;
-- 통보 처리. pay_state 4 결제 완료(청구액과 금액 대조), 9/64/70/71 취소, 그 밖은 무시(16 요청취소 포함, 실패로 보지 않는다).
-- 취소: 결제를 orig_mul_no(없으면 mul_no)로 찾는다. 70/71 은 price 를 취소 금액, orig_price 를 원래 결제 금액으로 본다.
-- 거두는 크레딧 = 묶음 총량 x 취소 금액 / 원 결제 금액, 단 남은 양을 넘지 않는다(잔액이 음수가 되지 않고 payapp_refund 가 먼저 거둔 몫과 겹치지 않는다).
-- 실패(failed): 결제는 됐는데 지급이 안 된 경우를 포함한다. 원문은 남고 콘솔 이벤트 payment.grant_failed 를 남긴다.
create or replace function public.payapp_process(p_notice bigint) returns text
language plpgsql security definer set search_path = public as $$
declare n payapp_notices; v_ws uuid; v_kind text; v_price int; v_pack credit_packs; v_pay uuid; v_bucket uuid; v_res text; v_state text; v_biz int; v_req payments;
  p payments; b credit_buckets; v_orig int; v_won int; v_claw bigint; v_key text; v_cid bigint; v_sum int; v_full boolean;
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
      perform emit_event(p.workspace_id, 'payment.cancelled', 'payment', p.id, jsonb_build_object('type', 'system'),
        jsonb_build_object('pay_state', v_state, 'won', v_won, 'credits_taken', v_claw, 'console', true));
      update payapp_notices set state = 'processed', processed_at = now() where id = n.id;
      return 'processed';
    end if;
    v_ws := split_part(coalesce(n.raw->>'var1', ''), ':', 1)::uuid;
    v_kind := split_part(coalesce(n.raw->>'var1', ''), ':', 2);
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

revoke all on function public.payapp_process(bigint), public.credit_auto_charge_record(uuid, text, text), public.credit_auto_charge_due(timestamptz) from public, anon, authenticated;
grant execute on function public.payapp_process(bigint), public.credit_auto_charge_record(uuid, text, text), public.credit_auto_charge_due(timestamptz) to service_role;
