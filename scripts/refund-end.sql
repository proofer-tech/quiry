-- 환불한 이용을 바로 끝낸다: Business+ 는 Free 로, 개별팩은 끄고, 다음 결제를 없애고, 환불한 매달 크레딧의 남은 몫을 거둔다. 두 번 돌려도 같다.
-- PayApp 취소는 하지 않는다(절차는 온톨로지 운영/환불-처리.md).
-- psql "$DB" -v pay=<payments.id> [-v packs=term,link] [-v dry=1] -f scripts/refund-end.sql    dry=1 이면 결과만 보고 되돌린다
\set ON_ERROR_STOP 1
\if :{?packs}
\else
  \set packs ''
\endif
\if :{?dry}
\else
  \set dry 0
\endif
begin;
select set_config('refund.pay', :'pay', true), set_config('refund.packs', :'packs', true) \g /dev/null
do $$
declare p payments; v_packs text[] := string_to_array(nullif(replace(current_setting('refund.packs'), ' ', ''), ''), ',');
  v_all text[]; v_ws uuid; v_total bigint; v_kept numeric; v_n int; b record; v_used bigint; v_target bigint; v_new bigint;
begin
  select workspace_id into v_ws from payments where id = current_setting('refund.pay')::uuid and kind in ('subscription', 'app_pack');
  if not found then raise exception 'no_payment (Business+ 나 개별팩 결제 행이 아니다)'; end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || v_ws::text));
  select * into p from payments where id = current_setting('refund.pay')::uuid for update;
  if p.status not in ('paid', 'cancelled') then raise exception 'bad_status:%', p.status; end if;
  -- 결과를 모르는 청구가 있으면 뒤늦게 성공 처리돼 다시 켜질 수 있다. PayApp 에서 확인해 그 행을 먼저 정리한다.
  if exists (select 1 from payments where workspace_id = v_ws and kind = p.kind and status in ('requested', 'unknown')) then raise exception 'pending_charge'; end if;
  if p.kind = 'subscription' then
    if v_packs is not null then raise exception 'packs 는 개별팩 결제에만 쓴다'; end if;
    if exists (select 1 from payments where workspace_id = v_ws and kind = 'subscription' and status = 'paid' and paid_at > p.paid_at) then raise exception 'newer_payment'; end if;
    update workspaces set plan = 'free', billing_state = 'lapsed', plan_grace_until = null, plan_renews_at = null where id = v_ws and plan = 'business';
    if found then
      perform emit_event(v_ws, 'workspace.plan_downgraded', 'workspace', v_ws, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'refunded', 'console', true));
    end if;
  else
    select array_agg(i->>'pack') into v_all from jsonb_array_elements(p.pack_items) i;
    v_packs := coalesce(v_packs, v_all);
    if not v_packs <@ v_all then raise exception 'pack_not_in_payment: 결제한 팩은 %', v_all; end if;
    if exists (select 1 from payments x, jsonb_array_elements(x.pack_items) i where x.workspace_id = v_ws and x.kind = 'app_pack' and x.status = 'paid' and x.paid_at > p.paid_at and i->>'pack' = any (v_packs)) then raise exception 'newer_payment'; end if;
    delete from workspace_app_packs where workspace_id = v_ws and pack = any (v_packs);
    get diagnostics v_n = row_count;
    if not exists (select 1 from workspace_app_packs where workspace_id = v_ws) then
      update workspaces set pack_renews_at = null, pack_grace_until = null where id = v_ws;
    end if;
    if v_n > 0 then
      perform emit_event(v_ws, 'app_pack.removed', 'workspace', v_ws, jsonb_build_object('type', 'system'),
        jsonb_build_object('count', v_n, 'reason', 'refunded', 'visibility', 'internal', 'console', true));
    end if;
    -- 이 결제로 지급한 묶음에서 남길 몫: 결제한 팩 가운데 아직 켜져 있는 팩의 매달 크레딧 비율
    select coalesce(sum(k.monthly_credits) filter (where a.pack is not null), 0)::numeric / sum(k.monthly_credits) into v_kept
      from app_packs k left join workspace_app_packs a on a.pack = k.code and a.workspace_id = v_ws where k.code = any (v_all);
  end if;
  -- 거두는 양: 남길 몫(base 는 지금 요금제의 매달 크레딧)에서 이미 쓴 양을 뺀 것만 남긴다. 충전 묶음(pack)은 건드리지 않는다.
  v_total := monthly_credits_total(v_ws);
  for b in select * from credit_buckets where workspace_id = v_ws and remaining > 0 and (expires_at is null or expires_at > now())
      and (kind = 'base' or (kind = 'grant' and payment_id = p.id)) for update loop
    if b.kind = 'base' then v_target := v_total; else v_target := round(b.amount * v_kept)::bigint; end if;
    if v_target is null then continue; end if;
    select coalesce(-sum(delta), 0) into v_used from credit_ledger where bucket_id = b.id and reason = 'consume';
    v_new := least(b.remaining, greatest(0, v_target - v_used));
    if v_new = b.remaining then continue; end if;
    -- base 는 amount 도 낮춘다. 그대로 두면 같은 달에 다시 결제해도 business_activate 가 크레딧을 채우지 않는다.
    update credit_buckets set remaining = v_new, amount = case when b.kind = 'base' then least(b.amount, greatest(v_target, v_used)) else b.amount end where id = b.id;
    insert into credit_ledger (workspace_id, bucket_id, delta, reason, ref_type, ref_id) values (v_ws, b.id, v_new - b.remaining, 'refund', 'payment', p.id::text);
    update workspaces set credit_balance = credit_balance - (b.remaining - v_new) where id = v_ws;
  end loop;
end $$;
select w.id as workspace_id, w.plan, w.billing_state, w.plan_renews_at, w.plan_cancel_at, w.pack_renews_at, w.pack_grace_until,
  (select string_agg(pack, ',' order by pack) from workspace_app_packs a where a.workspace_id = w.id) as packs, w.credit_balance
  from workspaces w join payments p on p.workspace_id = w.id where p.id = :'pay';
select :'dry' = '1' as is_dry \gset
\if :is_dry
  rollback;
  \echo '되돌렸다(dry=1)'
\else
  commit;
\endif
