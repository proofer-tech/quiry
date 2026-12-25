-- 개별팩 카드 결제 1: 첫 시작과 쓰는 중 더하기. 티켓 e8ecffe4, 요구 39e6f14f. 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261225050000_business_card_billing.sql(billing_cycle, business_next_renewal), 20261223010000_app_packs.sql, 20261225010000_payapp_cancel.sql(payapp_process).
-- 적용 순서: (1) 이 파일 (2) 앱 배포 (3) PACK_PAY_ENABLED 를 켠다(PAYAPP_ENABLED 도 켜져 있어야 한다). 코드가 먼저 나가도 PACK_PAY_ENABLED 가 꺼져 있으면 이 파일의 함수를 부르지 않는다.
-- 금액은 app_packs.price_won(월 공급가, VAT 별도)에서만 읽는다. billPay 의 price 는 VAT 포함 합계다. 외부 호출은 앱이 한다.
-- 활성화(팩 켜기와 크레딧 지급)는 app_pack_settle 하나뿐이고 billPay 결과(app_pack_charge_result)와 PayApp 통보(payapp_process, var1 = <워크스페이스>:apppack:<결제 행 id>)가 같은 함수를 부른다.
--   결제 행 한 건에 한 번만 지급한다: pack_settled_at 과 credit_buckets 의 결제당 grant 묶음 유일 색인 두 겹.

alter table public.payments drop constraint if exists payments_kind_check;
alter table public.payments add constraint payments_kind_check check (kind in ('subscription', 'pack', 'app_pack'));
alter table public.payments add column if not exists pack_items jsonb;      -- [{"pack":"term","price":14900}] 결제한 팩과 월 공급가
alter table public.payments add column if not exists pack_mode text check (pack_mode in ('start', 'add'));
alter table public.payments add column if not exists pack_supply int;       -- 이번 결제 공급가(더하기는 날수 비례). amount = supply + vat
alter table public.payments add column if not exists pack_credits bigint;   -- 이 결제로 바로 지급할 크레딧
alter table public.payments add column if not exists pack_settled_at timestamptz;
comment on column public.payments.billing_cycle is '카드 결제 회차: 갱신일(YYYY-MM-DD), 첫 결제 init:YYYY-MM-DD. 개별팩은 첫 시작 packinit:YYYY-MM-DD, 더하기 add:YYYY-MM-DD:<팩들>(같은 날 다른 팩을 더해도 겹치지 않는다). 같은 회차에 requested, paid, unknown 은 하나만.';
alter table public.workspaces add column if not exists pack_renews_at timestamptz;
comment on column public.workspaces.pack_renews_at is '개별팩 다음 결제일. 결제 행이 있는 개별팩 구독만 값이 있다(운영자가 켠 팩은 null 이라 청구하지 않는다). 결제일 일자는 billing_anchor_day.';
create unique index if not exists credit_buckets_payment_grant on public.credit_buckets (payment_id) where kind = 'grant' and payment_id is not null;

-- PayApp 최소 결제 금액(VAT 포함 price). 근거: https://docs.payapp.kr 등록결제(BILL) 결제 API(billPay) "최소 결제금액은 1,000원입니다." 2026-12-25 확인. 바뀌면 여기만 고친다.
create or replace function public.app_pack_min_charge() returns int language sql immutable as $$ select 1000 $$;

-- 결제 회차의 시작일: 다음 결제일 r 의 앞 달에서 결제일 a(없는 달은 말일). 예: r=3-31, a=31 -> 2-28.
create or replace function public.app_pack_cycle_start(r date, a int) returns date language sql immutable as $$
  select (date_trunc('month', r) - interval '1 month')::date + (least(a, extract(day from date_trunc('month', r) - interval '1 day')::int) - 1)
$$;

-- 결제 행을 먼저 만든다(외부 호출 전). null: 해당 없음(Free 가 아님, 팩 없음-이미 켜짐, 같은 회차 진행 중, 앱 금액과 요금표가 다름).
-- 첫 시작(pack_renews_at 없음): 공급가 = 팩 월 공급가 합, 크레딧 = 팩 매달 크레딧 합(전부). 결제일은 결제가 끝난 날(app_pack_settle).
-- 더하기: 공급가 = round(합 x 오늘부터 다음 결제일 전날까지 날수 / 이번 결제 주기 날수), 크레딧 = round(합 x 오늘부터 말일까지 날수 / 그달 날수). 다음 결제일부터는 전부 합산한다.
-- 합계(amount) = 공급가 + round(공급가 x 0.1). 더하기 합계가 PayApp 최소 금액보다 작으면 결제 없이 팩을 켜고 크레딧만 지급한다(activated: true, id 없음).
create or replace function public.app_pack_charge_begin(p_ws uuid, p_packs text[], p_expected int default null, p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w workspaces; v_packs text[]; v_mode text; v_sum int; v_cred bigint; v_supply int; v_vat int; v_amt int; v_cycle text; v_id uuid; v_items jsonb;
  v_today date := (p_now at time zone 'Asia/Seoul')::date; v_renew date; v_start date; v_cyc int; v_left int; v_mfirst date; v_dim int; v_mleft int;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into w from workspaces where id = p_ws and deleted_at is null;
  if not found or w.plan <> 'free' then return null; end if;
  select array_agg(distinct x order by x) into v_packs from unnest(p_packs) x;
  if v_packs is null or (select count(*) from app_packs where code = any (v_packs)) <> array_length(v_packs, 1) then return null; end if;
  if exists (select 1 from workspace_app_packs where workspace_id = p_ws and pack = any (v_packs)) then return null; end if;
  select sum(price_won), sum(monthly_credits), jsonb_agg(jsonb_build_object('pack', code, 'price', price_won) order by code)
    into v_sum, v_cred, v_items from app_packs where code = any (v_packs);
  if w.pack_renews_at is null then
    v_mode := 'start'; v_supply := v_sum; v_cycle := 'packinit:' || v_today;
  else
    v_mode := 'add'; v_cycle := 'add:' || v_today || ':' || array_to_string(v_packs, '+');
    v_renew := (w.pack_renews_at at time zone 'Asia/Seoul')::date;
    v_start := app_pack_cycle_start(v_renew, w.billing_anchor_day);
    v_cyc := v_renew - v_start;
    v_left := greatest(0, least(v_renew - v_today, v_cyc));
    v_supply := round(v_sum::numeric * v_left / v_cyc)::int;
    v_mfirst := date_trunc('month', v_today)::date;
    v_dim := (v_mfirst + interval '1 month')::date - v_mfirst;
    v_mleft := (v_mfirst + interval '1 month')::date - v_today;
    v_cred := round(v_cred::numeric * v_mleft / v_dim)::bigint;
  end if;
  v_vat := round(v_supply * 0.1)::int;
  v_amt := v_supply + v_vat;
  if p_expected is not null and v_amt <> p_expected then return null; end if; -- 앱이 아는 금액과 요금표가 다르면 청구하지 않는다
  if v_mode = 'add' and v_amt < app_pack_min_charge() then
    insert into workspace_app_packs (workspace_id, pack) select p_ws, unnest(v_packs) on conflict do nothing;
    perform app_pack_grant(p_ws, v_cred, null, p_now, 'add_free');
    return jsonb_build_object('id', null, 'activated', true, 'amount', v_amt, 'supply', v_supply, 'vat', v_vat, 'mode', v_mode, 'credits', v_cred, 'packs', v_packs);
  end if;
  insert into payments (workspace_id, kind, amount, vat, status, billing_cycle, pack_items, pack_mode, pack_supply, pack_credits, created_at)
    values (p_ws, 'app_pack', v_amt, v_vat, 'requested', v_cycle, v_items, v_mode, v_supply, v_cred, p_now)
    on conflict (workspace_id, billing_cycle) where billing_cycle is not null and status in ('requested', 'paid', 'unknown') do nothing returning id into v_id;
  if v_id is null then return null; end if;
  return jsonb_build_object('id', v_id, 'activated', false, 'amount', v_amt, 'supply', v_supply, 'vat', v_vat, 'mode', v_mode, 'credits', v_cred, 'packs', v_packs);
end $$;

-- 그달 말일에 끝나는 grant 묶음을 만든다. p_pay 가 있으면 결제당 한 번(유일 색인). 0 이하는 기록하지 않는다.
create or replace function public.app_pack_grant(p_ws uuid, p_amount bigint, p_pay uuid, p_at timestamptz, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_end timestamptz;
begin
  if p_amount is null or p_amount <= 0 then return; end if;
  v_end := (date_trunc('month', greatest(p_at, now()) at time zone 'Asia/Seoul') + interval '1 month') at time zone 'Asia/Seoul';
  insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at, payment_id) values (p_ws, 'grant', p_amount, p_amount, v_end, p_pay) returning id into v_id;
  insert into credit_ledger (workspace_id, bucket_id, delta, reason, ref_type, ref_id) values (p_ws, v_id, p_amount, 'grant', 'app_pack', coalesce(p_pay::text, p_reason));
  update workspaces set credit_balance = credit_balance + p_amount where id = p_ws;
  perform credits_unlock(p_ws);
end $$;

-- 결제가 끝난 행으로 팩을 켜고 크레딧을 지급한다. 두 경로(billPay 결과, PayApp 통보)가 모두 부르며 몇 번 불러도 한 번만 한다. 돌려주는 값: settled | already | unpaid | missing.
-- 첫 시작은 결제일(billing_anchor_day, pack_renews_at)도 이날로 정한다.
create or replace function public.app_pack_settle(p_pay uuid) returns text
language plpgsql security definer set search_path = public as $$
declare p payments; v_ws uuid; v_anchor int;
begin
  select workspace_id into v_ws from payments where id = p_pay and kind = 'app_pack';
  if not found then return 'missing'; end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || v_ws::text));
  select * into p from payments where id = p_pay for update;
  if p.pack_settled_at is not null then return 'already'; end if;
  if p.status <> 'paid' then return 'unpaid'; end if;
  insert into workspace_app_packs (workspace_id, pack) select p.workspace_id, i->>'pack' from jsonb_array_elements(p.pack_items) i on conflict do nothing;
  if p.pack_mode = 'start' then
    v_anchor := extract(day from p.created_at at time zone 'Asia/Seoul')::int;
    update workspaces set billing_anchor_day = v_anchor, pack_renews_at = business_next_renewal(p.created_at, v_anchor) where id = p.workspace_id;
  end if;
  perform app_pack_grant(p.workspace_id, p.pack_credits, p.id, p.created_at, 'pay');
  update payments set pack_settled_at = now() where id = p.id;
  perform emit_event(p.workspace_id, 'payment.paid', 'payment', p.id, jsonb_build_object('type', 'system'),
    jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'mode', p.pack_mode, 'packs', p.pack_items, 'console', true));
  return 'settled';
end $$;

-- billPay 결과 기록. outcome: paid | failed | unknown. requested 가 아닌 행은 건드리지 않는다(통보가 먼저 와 이미 처리됐으면 상태만 돌려준다).
-- paid: 결제 완료와 app_pack_settle. failed: 아무것도 켜지 않는다. unknown: 결과를 모름, 자동 재청구 없이 이벤트로 알린다.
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
    perform emit_event(p.workspace_id, 'payment.failed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'mode', p.pack_mode, 'console', true));
    return 'failed';
  elsif p_outcome = 'unknown' then
    update payments set status = 'unknown', raw = jsonb_build_object('error', left(coalesce(p_error, ''), 200)) where id = p.id;
    perform emit_event(p.workspace_id, 'payment.unconfirmed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.billing_cycle, 'amount', p.amount, 'reason', 'no_response', 'console', true));
    return 'unknown';
  end if;
  raise exception 'bad_outcome:%', p_outcome;
end $$;

-- 통보 처리: 20261225010000 과 같고 var1 종류 apppack 분기만 더했다.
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

revoke all on function public.app_pack_min_charge(), public.app_pack_cycle_start(date, int), public.app_pack_charge_begin(uuid, text[], int, timestamptz),
  public.app_pack_grant(uuid, bigint, uuid, timestamptz, text), public.app_pack_settle(uuid), public.app_pack_charge_result(uuid, text, text, text), public.payapp_process(bigint) from public, anon, authenticated;
grant execute on function public.app_pack_min_charge(), public.app_pack_cycle_start(date, int), public.app_pack_charge_begin(uuid, text[], int, timestamptz),
  public.app_pack_grant(uuid, bigint, uuid, timestamptz, text), public.app_pack_settle(uuid), public.app_pack_charge_result(uuid, text, text, text), public.payapp_process(bigint) to service_role;
