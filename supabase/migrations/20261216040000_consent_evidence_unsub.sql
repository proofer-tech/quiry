-- 수신 거부 링크로 생기는 동의 이력에도 접속 IP 와 User-Agent 를 남긴다(p_meta 를 consent_events.meta 로 넘긴다).
-- 적용은 파일만 만들고 운영 적용은 사용자 승인 뒤에 한다. 기존 호출은 기본값 '{}' 로 그대로 동작한다.
drop function if exists public.send_unsub_consent(uuid, uuid, boolean);
create or replace function public.send_unsub_consent(p_ws uuid, p_contact uuid, p_off boolean, p_meta jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare v_item uuid; v_status text;
begin
  if to_regclass('public.consent_items') is null then return; end if;
  select id into v_item from consent_items where workspace_id = p_ws and template_key = 'marketing_email';
  if v_item is null then return; end if;
  select status into v_status from consents where workspace_id = p_ws and contact_id = p_contact and item_id = v_item;
  if p_off and v_status is distinct from 'granted' then return; end if;
  if not p_off and v_status is distinct from 'withdrawn' then return; end if;
  perform cmd_consent(p_ws, '00000000-0000-0000-0000-000000000000', case when p_off then 'withdraw' else 'grant' end,
    jsonb_build_object('contact_id', p_contact, 'item_id', v_item, 'source', case when p_off then 'unsub_link' else 'unsub_undo' end, 'meta', coalesce(p_meta, '{}')));
end $$;
revoke all on function public.send_unsub_consent(uuid, uuid, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.send_unsub_consent(uuid, uuid, boolean, jsonb) to service_role;

drop function if exists public.cmd_send_unsub(text, boolean);
create or replace function public.cmd_send_unsub(p_recipient text, p_off boolean, p_meta jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare r send_recipients;
begin
  select * into r from send_recipients where id = p_recipient;
  if not found then raise exception 'recipient_not_found' using errcode = 'P0002'; end if;
  update send_recipients set unsub_at = case when p_off then coalesce(unsub_at, now()) end where id = r.id;
  if r.contact_id is not null then
    perform cmd_send_pref(r.workspace_id, jsonb_build_object('type', 'contact', 'id', r.contact_id), r.contact_id, 'mail', p_off, 'link');
    perform send_unsub_consent(r.workspace_id, r.contact_id, p_off, p_meta);
  end if;
  return jsonb_build_object('workspace_id', r.workspace_id, 'email', r.email, 'off', p_off);
end $$;
revoke all on function public.cmd_send_unsub(text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_send_unsub(text, boolean, jsonb) to service_role;
