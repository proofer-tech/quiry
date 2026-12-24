-- 등록한 카드로 크레딧 충전 결제(티켓 3a1d50fb, 요청 83ef5309). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261224000000_payapp_billing_card.sql, 20261225010000_payapp_cancel.sql. 적용 순서는 이 파일 먼저, 그다음 앱 배포를 권한다.
-- 코드가 먼저 나가도 PAYAPP_ENABLED 가 꺼져 있으면 이 함수들을 부르지 않는다(콘솔 화면은 이 함수를 읽지 않는다).
-- 흐름: payment_charge_begin(결제 행을 요청 전에 만든다) -> PayApp billPay -> payment_charge_finish(결과 기록과 이벤트).
-- 결과를 모르는 건(응답 유실, 시간 초과)은 provider_ref 가 빈 requested 행으로 남아 그 워크스페이스의 다음 청구를 막는다. 사람이 PayApp 에서 확인해 정리한다.

alter table public.payments add column if not exists pack_code text;
alter table public.payments add column if not exists charge_state text check (charge_state in ('pending', 'sent', 'failed', 'unknown'));
alter table public.payments add column if not exists charge_note text;
-- 결과가 정해지지 않은 청구는 워크스페이스마다 한 건까지만(이중 청구를 DB 에서 막는 마지막 장치).
create unique index if not exists payments_charge_inflight on public.payments (workspace_id)
  where kind = 'pack' and status = 'requested' and provider_ref is null and charge_state in ('pending', 'unknown');

-- 청구 시작. 반환 jsonb: {ok:true, payment_id, enc_bill, phone, buyer_name, amount, credits} 또는 {ok:false, error}.
-- error: no_workspace | unknown_pack | no_card | in_progress(이전 청구가 아직 정해지지 않음).
-- 자동 충전에서 카드가 없으면 실패 행과 이벤트를 남기고(자동 충전 판정이 24시간 동안 다시 부르지 않는다), 수동 충전은 오류만 돌려준다.
create or replace function public.payment_charge_begin(p_ws uuid, p_pack text, p_auto boolean, p_actor uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k credit_packs; c workspace_billing_cards; v_id uuid; v_actor jsonb;
begin
  v_actor := case when p_auto then jsonb_build_object('type', 'system') else jsonb_build_object('type', 'operator', 'id', p_actor) end;
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  if not exists (select 1 from workspaces where id = p_ws and deleted_at is null) then return jsonb_build_object('ok', false, 'error', 'no_workspace'); end if;
  select * into k from credit_packs where code = p_pack;
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_pack'); end if;
  select * into c from workspace_billing_cards where workspace_id = p_ws;
  if not found then
    if p_auto then
      insert into payments (workspace_id, kind, amount, vat, status, auto, pack_code, charge_state, charge_note)
        values (p_ws, 'pack', k.charge_won, k.charge_won - k.won, 'failed', true, k.code, 'failed', 'no_card');
      perform emit_event(p_ws, 'payment.charge_failed', 'workspace', p_ws, v_actor,
        jsonb_build_object('pack', k.code, 'amount', k.charge_won, 'auto', true, 'error', 'no_card', 'console', true));
    end if;
    return jsonb_build_object('ok', false, 'error', 'no_card');
  end if;
  if exists (select 1 from payments where workspace_id = p_ws and kind = 'pack' and status = 'requested' and provider_ref is null)
    or exists (select 1 from payments where workspace_id = p_ws and kind = 'pack' and auto and status = 'requested' and created_at > now() - interval '1 hour') then
    return jsonb_build_object('ok', false, 'error', 'in_progress');
  end if;
  begin
    insert into payments (workspace_id, kind, amount, vat, status, auto, pack_code, charge_state)
      values (p_ws, 'pack', k.charge_won, k.charge_won - k.won, 'requested', p_auto, k.code, 'pending') returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'in_progress');
  end;
  return jsonb_build_object('ok', true, 'payment_id', v_id, 'enc_bill', c.enc_bill, 'phone', c.buyer_phone, 'buyer_name', c.buyer_name, 'amount', k.charge_won, 'credits', k.credits);
end $$;

-- 청구 결과 기록. p_result: sent(PayApp 이 받아 mul_no 를 줌) | failed(PayApp 이 거절) | unknown(응답을 못 받음).
-- sent: 같은 mul_no 로 통보가 먼저 와 결제 행이 이미 있으면 그 행에 이 청구의 정보를 합치고 요청 행은 지운다. 지급은 통보(payapp_process)가 한다.
create or replace function public.payment_charge_finish(p_payment uuid, p_result text, p_mul_no text default null, p_error text default null, p_actor uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare p payments; v_actor jsonb; v_other uuid;
begin
  if p_result not in ('sent', 'failed', 'unknown') then raise exception 'bad_result'; end if;
  select * into p from payments where id = p_payment for update;
  if not found or p.charge_state not in ('pending', 'unknown') then return; end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || p.workspace_id::text));
  v_actor := case when p.auto then jsonb_build_object('type', 'system') else jsonb_build_object('type', 'operator', 'id', p_actor) end;
  if p_result = 'sent' then
    if coalesce(p_mul_no, '') = '' then raise exception 'no_mul_no'; end if;
    select id into v_other from payments where provider = 'payapp' and provider_ref = p_mul_no;
    if found then
      update payments set auto = p.auto, pack_code = p.pack_code, charge_state = 'sent' where id = v_other;
      delete from payments where id = p.id;
    else
      update payments set provider_ref = p_mul_no, charge_state = 'sent', charge_note = null where id = p.id;
    end if;
    perform emit_event(p.workspace_id, 'payment.charged', 'workspace', p.workspace_id, v_actor,
      jsonb_build_object('pack', p.pack_code, 'amount', p.amount, 'auto', p.auto, 'mul_no', p_mul_no, 'console', true));
  elsif p_result = 'failed' then
    update payments set status = 'failed', charge_state = 'failed', charge_note = left(coalesce(p_error, ''), 200) where id = p.id;
    perform emit_event(p.workspace_id, 'payment.charge_failed', 'workspace', p.workspace_id, v_actor,
      jsonb_build_object('pack', p.pack_code, 'amount', p.amount, 'auto', p.auto, 'error', left(coalesce(p_error, ''), 200), 'console', true));
  else
    update payments set charge_state = 'unknown', charge_note = left(coalesce(p_error, ''), 200) where id = p.id;
    perform emit_event(p.workspace_id, 'payment.charge_unknown', 'workspace', p.workspace_id, v_actor,
      jsonb_build_object('pack', p.pack_code, 'amount', p.amount, 'auto', p.auto, 'payment_id', p.id, 'error', left(coalesce(p_error, ''), 200), 'console', true));
  end if;
end $$;

-- 자동 충전 판정: 기존 조건에 두 가지를 더한다. (1) 결과가 정해지지 않은 청구가 있으면 건너뛴다. (2) 24시간 안에 실패한 자동 청구가 있으면 건너뛴다(카드 없음, 거절을 매시간 되풀이하지 않는다).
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
    if exists (select 1 from payments p where p.workspace_id = w.id and p.kind = 'pack' and p.status = 'requested' and p.provider_ref is null) then continue; end if;
    if exists (select 1 from payments p where p.workspace_id = w.id and p.auto and p.status = 'failed' and p.created_at > p_now - interval '24 hours') then continue; end if;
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

revoke all on function public.payment_charge_begin(uuid, text, boolean, uuid), public.payment_charge_finish(uuid, text, text, text, uuid), public.credit_auto_charge_due(timestamptz) from public, anon, authenticated;
grant execute on function public.payment_charge_begin(uuid, text, boolean, uuid), public.payment_charge_finish(uuid, text, text, text, uuid), public.credit_auto_charge_due(timestamptz) to service_role;
