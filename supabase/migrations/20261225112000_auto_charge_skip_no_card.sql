-- 카드가 없는 동안에는 자동 충전 대상에서 빼서 건너뛴다. 실패 결제 행과 실패 이벤트를 남기지 않고, 묶음과 켜짐 설정은 그대로 둔다. 카드를 다시 등록하면 다음 정기 작업부터 이어진다.
drop function if exists public.credit_auto_charge_due(timestamptz);

create or replace function public.credit_auto_charge_due(p_now timestamptz default now(), p_only uuid[] default null)
returns table (workspace_id uuid, pack_code text, won int, credits bigint) language plpgsql security definer set search_path = public as $$
declare w record; v_av bigint; v_tot bigint; v_24 bigint; v_base numeric; v_floor numeric; v_month timestamptz; v_n int;
begin
  v_month := date_trunc('month', p_now at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  for w in select id, auto_charge_pack, auto_charge_pct from workspaces
    where auto_charge_pack is not null and auto_charge_paused_at is null and deleted_at is null and (plan <> 'free' or exists (select 1 from workspace_app_packs a where a.workspace_id = workspaces.id)) and plan_grace_until is null and exists (select 1 from workspace_billing_cards c where c.workspace_id = workspaces.id) and (p_only is null or id = any(p_only)) order by id loop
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

revoke all on function public.credit_auto_charge_due(timestamptz, uuid[]) from public, anon, authenticated;
grant execute on function public.credit_auto_charge_due(timestamptz, uuid[]) to service_role;
