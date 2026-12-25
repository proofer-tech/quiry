-- Business+ 매달 결제: 카드가 없는 결제일에도 7일 유예를 시작한다(티켓 c090834d). 이전 정의는 카드가 없는 워크스페이스를 건너뛰어 유예 없이 계속 Business 였다.
-- 카드 없이 시작한 유예에서 카드를 다시 등록하면(실패 결제 0건) 정기 작업이 유예 안에서 첫 결제를 시도한다. 개별팩 app_pack_charge_due 와 같은 규칙이다. 그 밖의 판정은 20261225050000 과 같다. 멱등. 운영 DB 에는 사람이 적용한다.
create or replace function public.business_charge_due(p_now timestamptz default now())
returns table (workspace_id uuid, cycle text, attempt int) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare w record; p record; v_cycle text; v_failed int; v_start timestamptz; v_off int[] := array[1, 3, 5];
begin
  for p in select id, workspace_id as ws, billing_cycle as cyc, amount from payments where status = 'requested' and billing_cycle is not null and created_at < now() - interval '30 minutes' order by created_at loop
    update payments set status = 'unknown', raw = coalesce(raw, '{}'::jsonb) || jsonb_build_object('error', 'result_not_recorded') where id = p.id and status = 'requested';
    perform emit_event(p.ws, 'payment.unconfirmed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('cycle', p.cyc, 'amount', p.amount, 'reason', 'result_not_recorded', 'console', true));
  end loop;
  for w in select ws.id, ws.plan_renews_at, ws.plan_grace_until from workspaces ws
    where ws.plan = 'business' and ws.deleted_at is null and ws.plan_renews_at is not null and ws.plan_cancel_at is null
      order by ws.id loop
    if not exists (select 1 from workspace_billing_cards c where c.workspace_id = w.id) then
      if w.plan_renews_at <= p_now and w.plan_grace_until is null then perform business_payment_failed(w.id); end if;
      continue;
    end if;
    v_cycle := to_char(w.plan_renews_at at time zone 'Asia/Seoul', 'YYYY-MM-DD');
    if exists (select 1 from payments x where x.workspace_id = w.id and x.billing_cycle = v_cycle and x.status in ('requested', 'paid', 'unknown')) then continue; end if;
    select count(*) into v_failed from payments x where x.workspace_id = w.id and x.billing_cycle = v_cycle and x.status = 'failed';
    if w.plan_grace_until is null then
      if w.plan_renews_at > p_now or v_failed > 0 then continue; end if;
    else
      if w.plan_grace_until <= p_now or v_failed > array_length(v_off, 1) then continue; end if; -- v_failed = 0: 카드 없이 시작한 유예에서 카드를 다시 등록했다. 바로 첫 결제를 시도한다.
      v_start := w.plan_grace_until - interval '7 days';
      if v_failed > 0 and p_now < v_start + v_off[v_failed] * interval '1 day' then continue; end if;
    end if;
    return query select w.id, v_cycle, v_failed + 1;
  end loop;
end $$;
