-- 수신 거부 링크(D34): 메일을 보낸 사이트의 마케팅 동의만 철회한다. 고객은 워크스페이스마다 따로이므로 다른 사이트의 동의는 건드리지 않는다.
-- 기존 send_mail_off_at 쓰기는 남긴다(이전 코어와 함께 동작). 동의 기록은 cmd_consent 로만 쓴다.
-- 프로덕션 적용은 사용자 승인 뒤에 한다. 선행: 20261214060000_consent_cmd.sql, 20261214070000_consent_item_seed.sql.
create or replace function public.send_unsub_consent(p_ws uuid, p_contact uuid, p_off boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_item uuid; v_status text;
begin
  if to_regclass('public.consent_items') is null then return; end if;
  select id into v_item from consent_items where workspace_id = p_ws and template_key = 'marketing_email';
  if v_item is null then return; end if;
  select status into v_status from consents where workspace_id = p_ws and contact_id = p_contact and item_id = v_item;
  -- 철회는 동의했던 사람만, 되돌리기는 이 링크로 철회한 사람만 바꾼다(이미 같은 상태면 이력을 늘리지 않는다)
  if p_off and v_status is distinct from 'granted' then return; end if;
  if not p_off and v_status is distinct from 'withdrawn' then return; end if;
  perform cmd_consent(p_ws, '00000000-0000-0000-0000-000000000000', case when p_off then 'withdraw' else 'grant' end,
    jsonb_build_object('contact_id', p_contact, 'item_id', v_item, 'source', case when p_off then 'unsub_link' else 'unsub_undo' end));
end $$;
revoke all on function public.send_unsub_consent(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.send_unsub_consent(uuid, uuid, boolean) to service_role;
