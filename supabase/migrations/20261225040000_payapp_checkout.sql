-- 카드 등록 없이 결제창(payrequest)으로 크레딧을 한 번 결제하는 요청(티켓 c089c2f0, 요청 fbd57283). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261225020000_payapp_charge.sql. 적용 순서: 이 파일 먼저, 그다음 앱 배포. 코드가 먼저 나가면 payment_checkout_begin 이 없어 결제 영역만 오류로 닫히고 콘솔은 그대로 열린다.
-- 흐름: payment_checkout_begin(결제 행과 동의 기록, 같은 트랜잭션에서 이벤트) -> PayApp payrequest -> payment_checkout_finish(mul_no 기록). 지급은 통보(payapp_process)만 한다.
alter table public.payments add column if not exists consent_version text;
alter table public.payments add column if not exists consent_at timestamptz;
alter table public.payments add column if not exists consent_account uuid;

-- 반환 jsonb: {ok:true, payment_id, amount, credits} 또는 {ok:false, error}. error: no_workspace | unknown_pack | business_required | consent_required.
-- Free 이고 개별팩이 없는 워크스페이스는 business_required. 금액은 credit_packs.charge_won 에서만 읽는다.
create or replace function public.payment_checkout_begin(p_ws uuid, p_pack text, p_account uuid, p_consent_version text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k credit_packs; w workspaces; v_id uuid;
begin
  if coalesce(p_consent_version, '') = '' then return jsonb_build_object('ok', false, 'error', 'consent_required'); end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into w from workspaces where id = p_ws and deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_workspace'); end if;
  select * into k from credit_packs where code = p_pack;
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_pack'); end if;
  if w.plan = 'free' and not exists (select 1 from workspace_app_packs where workspace_id = p_ws) then
    return jsonb_build_object('ok', false, 'error', 'business_required');
  end if;
  insert into payments (workspace_id, kind, amount, vat, status, auto, pack_code, consent_version, consent_at, consent_account)
    values (p_ws, 'pack', k.charge_won, k.charge_won - k.won, 'requested', false, k.code, p_consent_version, now(), p_account) returning id into v_id;
  perform emit_event(p_ws, 'payment.checkout_requested', 'payment', v_id, jsonb_build_object('type', 'operator', 'id', p_account),
    jsonb_build_object('pack', k.code, 'amount', k.charge_won, 'consent_version', p_consent_version, 'console', true));
  return jsonb_build_object('ok', true, 'payment_id', v_id, 'amount', k.charge_won, 'credits', k.credits);
end $$;

-- 요청 결과 기록. p_mul_no 가 있으면 결제 행에 붙이고, 없으면 실패로 닫는다(결제창 주소를 못 받았으니 지급할 일이 없다).
create or replace function public.payment_checkout_finish(p_payment uuid, p_mul_no text, p_error text) returns void
language plpgsql security definer set search_path = public as $$
declare p payments;
begin
  select * into p from payments where id = p_payment and status = 'requested' and provider_ref is null for update;
  if not found then return; end if;
  if coalesce(p_mul_no, '') <> '' then
    update payments set provider_ref = p_mul_no where id = p.id;
  else
    update payments set status = 'failed', charge_note = left(coalesce(p_error, 'no_mul_no'), 200) where id = p.id;
    perform emit_event(p.workspace_id, 'payment.checkout_failed', 'payment', p.id, jsonb_build_object('type', 'system'),
      jsonb_build_object('pack', p.pack_code, 'amount', p.amount, 'error', left(coalesce(p_error, 'no_mul_no'), 200), 'console', true));
  end if;
end $$;
revoke all on function public.payment_checkout_begin(uuid, text, uuid, text), public.payment_checkout_finish(uuid, text, text) from public, anon, authenticated;
grant execute on function public.payment_checkout_begin(uuid, text, uuid, text), public.payment_checkout_finish(uuid, text, text) to service_role;
