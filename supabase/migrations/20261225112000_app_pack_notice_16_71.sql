-- 통보 처리: 20261225110000 과 같고, 개별팩 통보의 pay_state 16(요청취소)을 매달 결제 실패로 보지 않는다. Business 와 같이 ignored 로 끝나며 유예와 결제 행은 그대로다. 71(부분취소)은 취소 분기가 받는다. 매달 결제 실패는 billPay 결과와 카드 없는 결제일로만 정한다.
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
