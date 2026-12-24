-- 자동 충전 켜기와 끄기(티켓 4b344fd0, 요청 fbd57283 2단계). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222090000_business_billing.sql(auto_charge_* 열), 20261224000000_payapp_billing_card.sql(카드 표), 20261225010000_payapp_cancel.sql(credit_packs.charge_won).
-- 적용 순서: 이 파일 -> 앱 배포. 앱이 먼저 나가도 콘솔은 깨지지 않는다(자동 충전 켜기와 끄기만 이 파일이 없으면 실패하고, 읽는 열은 예전 마이그레이션에 있다).
-- 켤 때 동의 판(묶음, 기준 퍼센트, 월 상한, 청구액)을 이벤트 payload 에 남긴다. 기준 10% 와 월 3회 상한은 credit_auto_charge_due 가 지킨다.
-- 반환: enabled | no_card | business_required | unknown_pack | consent_required. 소유자 확인은 앱이 한다.
create or replace function public.auto_charge_enable(p_ws uuid, p_account uuid, p_pack text, p_consent_version text) returns text
language plpgsql security definer set search_path = public as $$
declare w workspaces; k credit_packs;
begin
  if coalesce(p_consent_version, '') = '' then return 'consent_required'; end if;
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into w from workspaces where id = p_ws and deleted_at is null for update;
  if not found or (w.plan = 'free' and not exists (select 1 from workspace_app_packs where workspace_id = p_ws)) then return 'business_required'; end if;
  if not exists (select 1 from workspace_billing_cards where workspace_id = p_ws) then return 'no_card'; end if;
  select * into k from credit_packs where code = p_pack;
  if not found then return 'unknown_pack'; end if;
  update workspaces set auto_charge_pack = k.code, auto_charge_pct = 10, auto_charge_paused_at = null where id = p_ws;
  perform emit_event(p_ws, 'workspace.auto_charge_enabled', 'workspace', p_ws, jsonb_build_object('type', 'operator', 'id', p_account),
    jsonb_build_object('pack', k.code, 'pct', 10, 'monthly_limit', 3, 'amount', k.charge_won, 'consent_version', p_consent_version, 'visibility', 'internal', 'console', true));
  return 'enabled';
end $$;

-- 끄기. 켜져 있지 않아도 성공한다. 반환: disabled
create or replace function public.auto_charge_disable(p_ws uuid, p_account uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  update workspaces set auto_charge_pack = null, auto_charge_paused_at = null where id = p_ws and deleted_at is null and auto_charge_pack is not null;
  if found then
    perform emit_event(p_ws, 'workspace.auto_charge_disabled', 'workspace', p_ws, jsonb_build_object('type', 'operator', 'id', p_account), jsonb_build_object('visibility', 'internal', 'console', true));
  end if;
  return 'disabled';
end $$;
revoke all on function public.auto_charge_enable(uuid, uuid, text, text), public.auto_charge_disable(uuid, uuid) from public, anon, authenticated;
grant execute on function public.auto_charge_enable(uuid, uuid, text, text), public.auto_charge_disable(uuid, uuid) to service_role;
