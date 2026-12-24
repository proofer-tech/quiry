-- 등록 카드 수동 충전에 서버 동의 확인과 결제 행 동의 기록을 붙인다(결제창 payment_checkout_begin 과 같은 컬럼).
-- 수동 충전(p_auto=false)은 p_consent_version 이 비어 있으면 결제 행을 만들기 전에 consent_required 로 거절한다. 자동 충전은 켤 때의 동의를 따르므로 검사하지 않는다.
-- 시그니처가 바뀌므로 옛 함수를 drop 해서 오버로드가 남지 않게 한다.
drop function if exists public.payment_charge_begin(uuid, text, boolean, uuid);
create or replace function public.payment_charge_begin(p_ws uuid, p_pack text, p_auto boolean, p_actor uuid default null, p_consent_version text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k credit_packs; c workspace_billing_cards; v_id uuid; v_actor jsonb;
begin
  v_actor := case when p_auto then jsonb_build_object('type', 'system') else jsonb_build_object('type', 'operator', 'id', p_actor) end;
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  if not exists (select 1 from workspaces where id = p_ws and deleted_at is null) then return jsonb_build_object('ok', false, 'error', 'no_workspace'); end if;
  select * into k from credit_packs where code = p_pack;
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_pack'); end if;
  if not p_auto and (coalesce(p_consent_version, '') = '' or p_actor is null) then return jsonb_build_object('ok', false, 'error', 'consent_required'); end if;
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
    insert into payments (workspace_id, kind, amount, vat, status, auto, pack_code, charge_state, consent_version, consent_at, consent_account)
      values (p_ws, 'pack', k.charge_won, k.charge_won - k.won, 'requested', p_auto, k.code, 'pending', case when p_auto then null else p_consent_version end, case when p_auto then null else now() end, case when p_auto then null else p_actor end) returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'in_progress');
  end;
  return jsonb_build_object('ok', true, 'payment_id', v_id, 'enc_bill', c.enc_bill, 'phone', c.buyer_phone, 'buyer_name', c.buyer_name, 'amount', k.charge_won, 'credits', k.credits);
end $$;
revoke all on function public.payment_charge_begin(uuid, text, boolean, uuid, text) from public, anon, authenticated;
grant execute on function public.payment_charge_begin(uuid, text, boolean, uuid, text) to service_role;
